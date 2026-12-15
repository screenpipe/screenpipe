// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! Durable, database-independent store for user-starred intervals.
//!
//! Commits star/unstar/edit actions immediately to a local atomic JSON file and
//! `raw_capture_ledger` so raw uploads proceed right away even when local
//! SQLite is absent or stalled.

use crate::raw_capture_ledger;
use anyhow::Result;
use chrono::{DateTime, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    collections::{BTreeMap, HashMap},
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, LazyLock, Mutex, Weak,
    },
};
use uuid::Uuid;

pub const RAW_STARRED_KIND: &str = "screenpipe.starred";
const STORE_FILENAME: &str = "starred_sessions.json";

pub fn stamp(t: DateTime<Utc>) -> String {
    t.to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn default_raw_emitted() -> bool {
    true
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct StoredStarredSession {
    pub id: String,
    pub start: String,
    pub end: String,
    pub hd_requested: bool,
    pub revision: i64,
    pub sequence: i64,
    pub updated_at: String,
    #[serde(default = "default_raw_emitted", skip_serializing)]
    raw_emitted: bool,
}

#[derive(Clone, Debug)]
pub struct SaveStarredRequest {
    pub id: String,
    pub start: DateTime<Utc>,
    pub end: DateTime<Utc>,
    pub hd_requested: bool,
    pub revision: i64,
}

#[derive(Clone, Debug)]
pub struct SaveStarredOutcome {
    pub session: StoredStarredSession,
    pub changed: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SaveStarredError {
    InvalidUuidOrRevision,
    InvalidRange,
    OutsideAccessibleHistory,
    HdUnavailable,
    Conflict,
    Storage(String),
}

impl SaveStarredError {
    pub fn message(&self) -> &str {
        match self {
            Self::InvalidUuidOrRevision => "valid UUID and nonnegative revision required",
            Self::InvalidRange => {
                "range must start in the past, be under 24 hours, and end within 2 hours from now"
            }
            Self::OutsideAccessibleHistory => "session starts outside accessible history",
            Self::HdUnavailable => "HD capture is unavailable",
            Self::Conflict => "sessions changed in another window; reload before saving",
            Self::Storage(_) => "could not access starred sessions",
        }
    }
}

pub fn validate_request(
    req: &SaveStarredRequest,
    now: DateTime<Utc>,
) -> Result<(), SaveStarredError> {
    if Uuid::parse_str(&req.id).is_err() || req.revision < 0 || req.revision == i64::MAX {
        return Err(SaveStarredError::InvalidUuidOrRevision);
    }
    if req.start > now
        || stamp(req.end) <= stamp(req.start)
        || req.end - req.start > chrono::Duration::hours(24)
        || req.end > now + chrono::Duration::hours(2)
    {
        return Err(SaveStarredError::InvalidRange);
    }
    Ok(())
}

fn default_version() -> u32 {
    1
}

fn default_next_sequence() -> i64 {
    1
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct StoreFile {
    #[serde(default = "default_version")]
    version: u32,
    #[serde(default = "default_next_sequence")]
    next_sequence: i64,
    #[serde(default)]
    sessions: BTreeMap<String, StoredStarredSession>,
}

impl Default for StoreFile {
    fn default() -> Self {
        Self {
            version: 1,
            next_sequence: 1,
            sessions: BTreeMap::new(),
        }
    }
}

pub struct StarredIntervalStore {
    path: PathBuf,
    write_lock: Mutex<()>,
    inner: Mutex<StoreFile>,
    revision_counter: AtomicU64,
    db_imported: AtomicBool,
}

static STORES: LazyLock<Mutex<HashMap<PathBuf, Weak<StarredIntervalStore>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

impl StarredIntervalStore {
    pub fn open(data_dir: &Path) -> Result<Arc<Self>> {
        fs::create_dir_all(data_dir)?;
        let key = data_dir
            .canonicalize()
            .unwrap_or_else(|_| data_dir.to_path_buf());
        let mut map = STORES.lock().unwrap_or_else(|e| e.into_inner());
        map.retain(|_, weak| weak.strong_count() > 0);
        if let Some(existing) = map.get(&key).and_then(Weak::upgrade) {
            return Ok(existing);
        }
        let path = key.join(STORE_FILENAME);
        let mut file: StoreFile = match fs::read(&path) {
            Ok(bytes) => serde_json::from_slice(&bytes)?,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => StoreFile::default(),
            Err(error) => return Err(error.into()),
        };
        let max_seq = file
            .sessions
            .values()
            .map(|s| s.sequence)
            .max()
            .unwrap_or(0);
        if file.next_sequence <= max_seq {
            file.next_sequence = max_seq + 1;
        }
        let store = Arc::new(Self {
            path,
            write_lock: Mutex::new(()),
            inner: Mutex::new(file),
            revision_counter: AtomicU64::new(0),
            db_imported: AtomicBool::new(false),
        });
        map.insert(key, Arc::downgrade(&store));
        Ok(store)
    }

    pub async fn open_async(data_dir: PathBuf) -> Result<Arc<Self>> {
        tokio::task::spawn_blocking(move || Self::open(&data_dir))
            .await
            .map_err(anyhow::Error::from)?
    }

    pub fn revision_counter(&self) -> u64 {
        self.revision_counter.load(Ordering::SeqCst)
    }

    pub fn is_db_imported(&self) -> bool {
        self.db_imported.load(Ordering::Acquire)
    }

    pub fn mark_db_imported(&self) {
        self.db_imported.store(true, Ordering::Release);
    }

    pub fn has_session(&self, id: &str) -> bool {
        self.inner
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .sessions
            .contains_key(id)
    }

    pub fn get(&self, id: &str, cutoff: Option<&str>) -> Option<StoredStarredSession> {
        let guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard
            .sessions
            .get(id)
            .filter(|s| cutoff.is_none_or(|c| s.start.as_str() >= c))
            .cloned()
    }

    pub fn list(
        &self,
        start: &str,
        end: &str,
        limit: u32,
        offset: u32,
        cutoff: Option<&str>,
    ) -> Vec<StoredStarredSession> {
        let guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let mut rows: Vec<StoredStarredSession> = guard
            .sessions
            .values()
            .filter(|s| {
                s.end.as_str() > start
                    && s.start.as_str() < end
                    && cutoff.is_none_or(|c| s.start.as_str() >= c)
            })
            .cloned()
            .collect();
        rows.sort_by(|a, b| b.start.cmp(&a.start).then_with(|| a.id.cmp(&b.id)));
        rows.into_iter()
            .skip(offset as usize)
            .take(limit.min(100) as usize)
            .collect()
    }

    pub fn all_sessions(&self) -> Vec<StoredStarredSession> {
        let guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard.sessions.values().cloned().collect()
    }

    pub fn active_until_ms(&self, now: DateTime<Utc>) -> i64 {
        let now_s = stamp(now);
        let guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard
            .sessions
            .values()
            .find(|s| s.start <= now_s && s.end > now_s)
            .and_then(|s| DateTime::parse_from_rfc3339(&s.end).ok())
            .map(|dt| dt.timestamp_millis())
            .unwrap_or(0)
    }

    fn needs_db_import(&self, rows: &[(String, String, String, bool, i64)]) -> bool {
        let guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        rows.iter().any(|(id, _, _, _, revision)| {
            guard
                .sessions
                .get(id)
                .is_none_or(|existing| *revision > existing.revision)
        })
    }

    pub fn import_from_db(
        &self,
        rows: &[(String, String, String, bool, i64)],
    ) -> Result<bool, String> {
        let _writer = self.write_lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut next_file = self.inner.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let mut changed = false;
        for (id, start, end, hd_requested, revision) in rows {
            let should_import = next_file
                .sessions
                .get(id)
                .is_none_or(|existing| *revision > existing.revision);
            if should_import {
                let sequence = next_file.next_sequence.max(1);
                next_file.next_sequence = sequence + 1;
                next_file.sessions.insert(
                    id.clone(),
                    StoredStarredSession {
                        id: id.clone(),
                        start: start.clone(),
                        end: end.clone(),
                        hd_requested: *hd_requested,
                        revision: *revision,
                        sequence,
                        updated_at: start.clone(),
                        raw_emitted: true,
                    },
                );
                changed = true;
            }
        }
        if changed {
            let bytes = serde_json::to_vec(&next_file).map_err(|e| e.to_string())?;
            persist(&self.path, &bytes).map_err(|e| e.to_string())?;
            *self.inner.lock().unwrap_or_else(|e| e.into_inner()) = next_file;
            self.revision_counter.fetch_add(1, Ordering::SeqCst);
        }
        self.db_imported.store(true, Ordering::Release);
        Ok(changed)
    }

    pub async fn import_from_db_async(
        self: &Arc<Self>,
        rows: Vec<(String, String, String, bool, i64)>,
    ) -> Result<bool, String> {
        if !self.needs_db_import(&rows) {
            self.db_imported.store(true, Ordering::Release);
            return Ok(false);
        }
        let store = Arc::clone(self);
        tokio::task::spawn_blocking(move || store.import_from_db(&rows))
            .await
            .map_err(|e| e.to_string())?
    }

    pub fn save(
        &self,
        req: &SaveStarredRequest,
        now: DateTime<Utc>,
        cutoff: Option<DateTime<Utc>>,
        hd_available: bool,
    ) -> Result<SaveStarredOutcome, SaveStarredError> {
        validate_request(req, now)?;
        if cutoff.is_some_and(|c| req.start < c) {
            return Err(SaveStarredError::OutsideAccessibleHistory);
        }
        if req.hd_requested && req.end > now && !hd_available {
            return Err(SaveStarredError::HdUnavailable);
        }

        let start_s = stamp(req.start);
        let end_s = stamp(req.end);
        let now_s = stamp(now);

        let _writer = self.write_lock.lock().unwrap_or_else(|e| e.into_inner());
        let current = self.inner.lock().unwrap_or_else(|e| e.into_inner()).clone();

        if let Some(prev) = current.sessions.get(&req.id) {
            if prev.start == start_s
                && prev.end == end_s
                && prev.hd_requested == req.hd_requested
                && (prev.revision == req.revision || prev.revision == req.revision + 1)
            {
                if !prev.raw_emitted {
                    append_raw_starred_interval(now, prev)
                        .map_err(|e| SaveStarredError::Storage(e.to_string()))?;
                    if let Some(entry) = self
                        .inner
                        .lock()
                        .unwrap_or_else(|e| e.into_inner())
                        .sessions
                        .get_mut(&req.id)
                    {
                        entry.raw_emitted = true;
                    }
                }
                let mut returned = prev.clone();
                returned.raw_emitted = true;
                return Ok(SaveStarredOutcome {
                    session: returned,
                    changed: false,
                });
            }
            if prev.revision != req.revision {
                return Err(SaveStarredError::Conflict);
            }
        } else if req.revision != 0 {
            return Err(SaveStarredError::Conflict);
        }

        if start_s <= now_s
            && end_s > now_s
            && current
                .sessions
                .values()
                .any(|s| s.id != req.id && s.start <= now_s && s.end > now_s)
        {
            return Err(SaveStarredError::Conflict);
        }

        let revision = current.sessions.get(&req.id).map_or(1, |p| p.revision + 1);
        let sequence = current.next_sequence.max(1);
        let ledger_enabled = raw_capture_ledger::is_enabled();
        let mut next = StoredStarredSession {
            id: req.id.clone(),
            start: start_s,
            end: end_s,
            hd_requested: req.hd_requested,
            revision,
            sequence,
            updated_at: now_s,
            raw_emitted: !ledger_enabled,
        };

        // Persist the store file and advance `next_sequence` BEFORE emitting to
        // `raw_capture_ledger`, without holding the in-memory reader mutex across `fsync`.
        let mut next_file = current;
        next_file.next_sequence = sequence + 1;
        next_file.sessions.insert(next.id.clone(), next.clone());
        let bytes =
            serde_json::to_vec(&next_file).map_err(|e| SaveStarredError::Storage(e.to_string()))?;
        persist(&self.path, &bytes).map_err(|e| SaveStarredError::Storage(e.to_string()))?;
        *self.inner.lock().unwrap_or_else(|e| e.into_inner()) = next_file;
        self.revision_counter.fetch_add(1, Ordering::SeqCst);

        if ledger_enabled {
            append_raw_starred_interval(now, &next)
                .map_err(|e| SaveStarredError::Storage(e.to_string()))?;
            next.raw_emitted = true;
            if let Some(entry) = self
                .inner
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .sessions
                .get_mut(&next.id)
            {
                entry.raw_emitted = true;
            }
        }

        Ok(SaveStarredOutcome {
            session: next,
            changed: true,
        })
    }

    pub async fn save_async(
        self: &Arc<Self>,
        req: SaveStarredRequest,
        now: DateTime<Utc>,
        cutoff: Option<DateTime<Utc>>,
        hd_available: bool,
    ) -> Result<SaveStarredOutcome, SaveStarredError> {
        let store = Arc::clone(self);
        tokio::task::spawn_blocking(move || store.save(&req, now, cutoff, hd_available))
            .await
            .map_err(|e| SaveStarredError::Storage(e.to_string()))?
    }
}

fn append_raw_starred_interval(
    captured_at: DateTime<Utc>,
    session: &StoredStarredSession,
) -> Result<()> {
    let payload = serde_json::to_string(&json!({
        "starred_id": session.id,
        "start_at": session.start,
        "end_at": session.end,
        "hd_requested": session.hd_requested,
        "revision": session.revision,
        "sequence": session.sequence,
    }))?;
    raw_capture_ledger::append(
        captured_at,
        json!({
            "stream_id": "starred",
            "sequence": session.sequence,
        }),
        vec![json!({
            "kind": RAW_STARRED_KIND,
            "schema_version": 1,
            "media_type": "application/json",
            "encoding": "utf8",
            "payload": payload,
        })],
    )
}

fn persist(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let parent = path.parent().expect("starred store path has parent");
    let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
    tmp.write_all(bytes)?;
    tmp.as_file().sync_all()?;
    tmp.persist(path).map_err(|error| error.error)?;
    #[cfg(unix)]
    fs::File::open(parent)?.sync_all()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    static TEST_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

    #[tokio::test]
    async fn star_and_unstar_append_immediately_to_raw_ledger_without_sqlite_and_survive_reopen(
    ) -> Result<()> {
        let _guard = TEST_LOCK.lock().await;
        struct Reset;
        impl Drop for Reset {
            fn drop(&mut self) {
                raw_capture_ledger::disable();
            }
        }
        let _reset = Reset;
        let spool_dir = tempfile::tempdir()?;
        let data_dir = tempfile::tempdir()?;
        raw_capture_ledger::configure(
            spool_dir.path().to_path_buf(),
            "workspace-1".into(),
            "sp_device_v1_0123456789abcdef0123456789abcdef".into(),
        )?;

        let store = StarredIntervalStore::open_async(data_dir.path().to_path_buf()).await?;
        let now = DateTime::parse_from_rfc3339("2026-12-12T10:00:00Z")?.with_timezone(&Utc);
        let id = Uuid::new_v4().to_string();

        // 1. Star for 60 minutes — wakes raw_upload immediately, no SQLite present.
        let created = store
            .save_async(
                SaveStarredRequest {
                    id: id.clone(),
                    start: now,
                    end: now + chrono::Duration::minutes(60),
                    hd_requested: false,
                    revision: 0,
                },
                now,
                None,
                false,
            )
            .await
            .expect("star succeeds without SQLite");
        tokio::time::timeout(
            std::time::Duration::from_secs(1),
            raw_capture_ledger::wait_for_append(),
        )
        .await?;
        assert!(created.changed);
        assert_eq!(created.session.revision, 1);
        assert_eq!(created.session.sequence, 1);

        // Idempotent retry does not emit a duplicate raw ledger package.
        let retry = store
            .save_async(
                SaveStarredRequest {
                    id: id.clone(),
                    start: now,
                    end: now + chrono::Duration::minutes(60),
                    hd_requested: false,
                    revision: 0,
                },
                now,
                None,
                false,
            )
            .await
            .expect("idempotent retry succeeds");
        assert!(!retry.changed);
        assert_eq!(raw_capture_ledger::pending()?.len(), 1);

        // 2. Unstar (end active session after 5 minutes) — emits revision 2 immediately.
        let ended_at = now + chrono::Duration::minutes(5);
        let ended = store
            .save_async(
                SaveStarredRequest {
                    id: id.clone(),
                    start: now,
                    end: ended_at,
                    hd_requested: false,
                    revision: 1,
                },
                ended_at,
                None,
                false,
            )
            .await
            .expect("unstar succeeds without SQLite");
        assert!(ended.changed);
        assert_eq!(ended.session.revision, 2);
        assert_eq!(ended.session.sequence, 2);

        let pending = raw_capture_ledger::pending()?;
        assert_eq!(pending.len(), 2);
        let mut payloads = Vec::new();
        for item in &pending {
            let text = String::from_utf8(raw_capture_ledger::read(item)?)?;
            let mut lines = text.lines();
            let header: Value = serde_json::from_str(lines.next().unwrap())?;
            assert_eq!(header["format"], "screenpipe.raw-capture-ledger");
            let entry: Value = serde_json::from_str(lines.next().unwrap())?;
            assert_eq!(entry["kind"], RAW_STARRED_KIND);
            assert_eq!(entry["schema_version"], 1);
            assert_eq!(entry["media_type"], "application/json");
            assert_eq!(entry["encoding"], "utf8");
            let star: Value = serde_json::from_str(entry["payload"].as_str().unwrap())?;
            payloads.push(star);
        }
        payloads.sort_by_key(|p| p["revision"].as_i64().unwrap());
        assert_eq!(payloads[0]["starred_id"], id);
        assert_eq!(payloads[0]["revision"], 1);
        assert_eq!(payloads[0]["sequence"], 1);
        assert_eq!(
            payloads[0]["end_at"],
            stamp(now + chrono::Duration::minutes(60))
        );
        assert_eq!(payloads[1]["starred_id"], id);
        assert_eq!(payloads[1]["revision"], 2);
        assert_eq!(payloads[1]["sequence"], 2);
        assert_eq!(payloads[1]["end_at"], stamp(ended_at));

        // 3. Reopening from disk preserves revision and sequence.
        drop(store);
        let reopened = StarredIntervalStore::open_async(data_dir.path().to_path_buf()).await?;
        let fetched = reopened.get(&id, None).expect("persisted on disk");
        assert_eq!(fetched.revision, 2);
        assert_eq!(fetched.sequence, 2);
        assert_eq!(fetched.end, stamp(ended_at));
        Ok(())
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn persist_failure_does_not_emit_raw_ledger_or_advance_sequence() -> Result<()> {
        use std::os::unix::fs::PermissionsExt;

        let _guard = TEST_LOCK.lock().await;
        struct Reset;
        impl Drop for Reset {
            fn drop(&mut self) {
                raw_capture_ledger::disable();
            }
        }
        let _reset = Reset;
        let spool_dir = tempfile::tempdir()?;
        let data_dir = tempfile::tempdir()?;
        raw_capture_ledger::configure(
            spool_dir.path().to_path_buf(),
            "workspace-ro".into(),
            "sp_device_v1_0123456789abcdef0123456789abcdef".into(),
        )?;

        let store = StarredIntervalStore::open_async(data_dir.path().to_path_buf()).await?;
        fs::set_permissions(data_dir.path(), fs::Permissions::from_mode(0o555))?;
        let now = DateTime::parse_from_rfc3339("2026-12-12T10:00:00Z")?.with_timezone(&Utc);
        let id = Uuid::new_v4().to_string();

        let failed = store
            .save_async(
                SaveStarredRequest {
                    id: id.clone(),
                    start: now,
                    end: now + chrono::Duration::minutes(15),
                    hd_requested: false,
                    revision: 0,
                },
                now,
                None,
                false,
            )
            .await;
        fs::set_permissions(data_dir.path(), fs::Permissions::from_mode(0o755))?;
        assert!(matches!(failed, Err(SaveStarredError::Storage(_))));
        assert!(raw_capture_ledger::pending()?.is_empty());

        let recovered = store
            .save_async(
                SaveStarredRequest {
                    id,
                    start: now,
                    end: now + chrono::Duration::minutes(15),
                    hd_requested: false,
                    revision: 0,
                },
                now,
                None,
                false,
            )
            .await
            .expect("retry succeeds once directory is writable");
        assert_eq!(recovered.session.sequence, 1);
        assert_eq!(raw_capture_ledger::pending()?.len(), 1);
        Ok(())
    }
}
