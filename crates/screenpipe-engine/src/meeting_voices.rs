// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! Optional, in-memory voice suggestions for finished meetings. Only the
//! transcript response is decorated. Never write speaker IDs or sync vectors.
use crate::history_access::HistoryAccessPolicy;
use chrono::{DateTime, NaiveDateTime, Utc};
use futures::StreamExt;
use screenpipe_audio::speaker::{
    models::{ensure_model_file, PyannoteModel},
    segment::VoiceSampler,
};
use screenpipe_db::{DatabaseManager, MeetingRecord, MeetingTranscriptSegment};
use std::{
    collections::{BTreeMap, HashMap},
    path::PathBuf,
    sync::{Arc, RwLock},
    time::Duration,
};
use tokio::sync::watch;

type Vector = Vec<f32>;
type Profiles = BTreeMap<String, Vector>;
const MIN_VOTES: usize = 5;

fn unit(mut v: Vector) -> Option<Vector> {
    let norm = dot(&v, &v).sqrt();
    if !norm.is_finite() || norm < 1e-6 {
        return None;
    }
    for x in &mut v {
        *x /= norm;
    }
    Some(v)
}

fn dot(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() {
        return 0.;
    }
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}

fn center(samples: &[&Vector]) -> Option<Vector> {
    let mut sum = vec![0.; samples.first()?.len()];
    for v in samples {
        if v.len() != sum.len() {
            return None;
        }
        for (x, y) in sum.iter_mut().zip(*v) {
            *x += y;
        }
    }
    unit(sum)
}

fn enroll(samples: &[&Vector]) -> Option<Vector> {
    let mean = center(samples)?;
    let medoid = samples
        .iter()
        .max_by(|a, b| dot(a, &mean).total_cmp(&dot(b, &mean)))?;
    let keep: Vec<_> = samples
        .iter()
        .copied()
        .filter(|v| dot(v, medoid) >= 0.45)
        .collect();
    if keep.len() < MIN_VOTES || keep.len() * 2 <= samples.len() {
        return None;
    }
    center(&keep)
}

// Compare against everyone before applying the roster veto. Filtering first
// would turn a weak runner-up into a confident match on a small call.
fn identify<'a>(v: &[f32], profiles: &'a Profiles, guests: &[String]) -> Option<&'a str> {
    let mut scores: Vec<_> = profiles.iter().map(|(name, p)| (dot(v, p), name)).collect();
    scores.sort_unstable_by(|a, b| b.0.total_cmp(&a.0));
    let &(score, name) = scores.first()?;
    (score >= 0.65 && score - scores.get(1).map_or(0., |s| s.0) >= 0.08 && guests.contains(name))
        .then_some(name)
}

fn roster(raw: &str, owner: &str) -> Option<Vec<String>> {
    let mut people: Vec<_> = raw.split(',').map(|s| s.trim().to_lowercase()).collect();
    if people.iter().any(|s| s.is_empty()) || people.len() < 2 {
        return None;
    }
    people.sort();
    let n = people.len();
    people.dedup();
    if people.len() != n {
        return None;
    }
    let index = people.binary_search(&owner.trim().to_lowercase()).ok()?;
    people.remove(index);
    Some(people)
}

fn time(s: &str) -> Option<i64> {
    Some(DateTime::parse_from_rfc3339(s).ok()?.timestamp_millis())
}

#[derive(Clone, PartialEq)]
struct Call {
    start: i64,
    end: i64,
    attendees: String,
    guests: Vec<String>,
}

struct Evidence {
    call: Call,
    windows: BTreeMap<i64, Vector>,
}

struct Matches {
    call: Call,
    names: BTreeMap<i64, String>,
}

fn reconcile(calls: &HashMap<i64, Evidence>) -> HashMap<i64, Matches> {
    let mut ordered: Vec<_> = calls.iter().collect();
    ordered.sort_by_key(|(id, e)| (e.call.start, **id));
    let mut profiles = Profiles::new();
    let mut result = HashMap::new();
    for (&id, e) in ordered {
        let guests = &e.call.guests;
        let mut votes = HashMap::new();
        let mut names = BTreeMap::new();
        for (&start, v) in &e.windows {
            if let Some(name) = identify(v, &profiles, guests) {
                *votes.entry(name.to_owned()).or_insert(0usize) += 1;
                names.insert(start, name.to_owned());
            }
        }
        names.retain(|_, name| votes[name.as_str()] >= MIN_VOTES);
        if !names.is_empty() {
            result.insert(
                id,
                Matches {
                    call: e.call.clone(),
                    names,
                },
            );
        }
        if guests.len() == 1 && !profiles.contains_key(&guests[0]) {
            if let Some(v) = enroll(&e.windows.values().collect::<Vec<_>>()) {
                // A wrong calendar entry must not enroll a known voice twice.
                if profiles.values().all(|p| dot(&v, p) < 0.65) {
                    profiles.insert(guests[0].clone(), v);
                }
            }
        }
    }
    result
}

#[derive(Default, Clone)]
pub struct VoiceLabels(Arc<RwLock<HashMap<i64, Matches>>>);

fn anonymous(name: Option<&str>) -> bool {
    let n = name.unwrap_or_default().trim().to_lowercase();
    matches!(n.as_str(), "" | "speaker" | "unknown")
        || n.strip_prefix("speaker ")
            .is_some_and(|s| s.parse::<u32>().is_ok())
}

impl VoiceLabels {
    pub(crate) fn apply(
        &self,
        m: &MeetingRecord,
        rows: &mut [MeetingTranscriptSegment],
        policy: &HistoryAccessPolicy,
    ) {
        let Ok(labels) = self.0.read() else { return };
        let Some(found) = labels.get(&m.id) else {
            return;
        };
        if m.attendees.as_ref() != Some(&found.call.attendees)
            || time(&m.meeting_start) != Some(found.call.start)
            || m.meeting_end.as_deref().and_then(time) != Some(found.call.end)
            || policy
                .cutoff(Utc::now())
                .is_some_and(|t| t.timestamp_millis() > found.call.start)
        {
            return;
        }
        for row in rows {
            if row.meeting_id != m.id
                || row.source != "live"
                || row.device_name != "Meeting Tap"
                || row.device_type != "output"
                || row.speaker_id.is_some()
                || !anonymous(row.speaker_name.as_deref())
            {
                continue;
            }
            let Some(ts) = time(&row.captured_at) else {
                continue;
            };
            // No propagation across a session label. Streaming providers can
            // reuse the same number for a different person after reconnects.
            if let Some((&start, name)) = found.names.range(..=ts).next_back() {
                if (1000..9500).contains(&(ts - start)) {
                    row.speaker_name = Some(name.clone());
                }
            }
        }
    }
}

async fn files(db: &DatabaseManager, call: &Call) -> anyhow::Result<Vec<(i64, PathBuf)>> {
    // Recorder names are UTC chunk ends. Use the timestamp index to bound
    // reads, then verify the exact channel and decoded interval separately.
    let paths = sqlx::query_scalar::<_, String>(
        "SELECT file_path FROM audio_chunks WHERE timestamp >= ? AND timestamp <= ?
         AND file_path LIKE '%/Meeting Tap (output)_%' ORDER BY timestamp LIMIT 512",
    )
    .bind(DateTime::from_timestamp_millis(call.start - 60000))
    .bind(DateTime::from_timestamp_millis(call.end + 60000))
    .fetch_all(&db.pool)
    .await?;
    let mut files = BTreeMap::new();
    for path in paths {
        let path = PathBuf::from(path);
        let Some(stamp) = path
            .file_name()
            .and_then(|n| n.to_str())
            .and_then(|n| n.strip_prefix("Meeting Tap (output)_"))
            .and_then(|n| n.strip_suffix(".mp4"))
        else {
            continue;
        };
        let Ok(end) = NaiveDateTime::parse_from_str(stamp, "%Y-%m-%d_%H-%M-%S") else {
            continue;
        };
        let end = end.and_utc().timestamp_millis();
        if end > call.start && end <= call.end {
            files.insert(end, path);
        }
    }
    let limit = if call.guests.len() == 1 { 12 } else { 36 };
    let count = files.len();
    let mut selected = Vec::new();
    for (i, pair) in files.into_iter().enumerate() {
        if i * limit / count >= selected.len() {
            selected.push(pair);
        }
    }
    Ok(selected)
}

async fn refresh(
    db: &DatabaseManager,
    root: &std::path::Path,
    policy: &HistoryAccessPolicy,
    owner: &str,
    cache: &mut HashMap<i64, Evidence>,
    labels: &VoiceLabels,
) -> anyhow::Result<()> {
    let now = Utc::now();
    let mut calls = Vec::new();
    for m in db.list_meetings(None, None, None, 48, 0).await? {
        let (Some(start), Some(end), Some(attendees)) = (
            time(&m.meeting_start),
            m.meeting_end.as_deref().and_then(time),
            m.attendees,
        ) else {
            continue;
        };
        if end - start < 50000
            || end > now.timestamp_millis()
            || policy
                .cutoff(now)
                .is_some_and(|t| start < t.timestamp_millis())
        {
            continue;
        }
        let Some(guests) = roster(&attendees, owner) else {
            continue;
        };
        calls.push((
            m.id,
            Call {
                start,
                end,
                attendees,
                guests,
            },
        ));
    }
    cache.retain(|id, e| calls.iter().any(|(i, c)| i == id && c == &e.call));
    let mut sampler = None;
    for (id, call) in calls.into_iter().rev() {
        if cache.contains_key(&id) {
            continue;
        }
        let paths = files(db, &call).await?;
        if paths.is_empty() {
            continue;
        }
        if sampler.is_none() {
            let seg = ensure_model_file(PyannoteModel::Segmentation).await?;
            let emb = ensure_model_file(PyannoteModel::Embedding).await?;
            sampler =
                Some(tokio::task::spawn_blocking(move || VoiceSampler::load(&seg, &emb)).await??);
        }
        let mut windows = BTreeMap::new();
        for (end, path) in paths {
            if path.parent() != Some(root) {
                continue;
            }
            let mut active = sampler.take().expect("sampler initialized");
            let (returned, result) = tokio::task::spawn_blocking(move || {
                let sample = std::fs::symlink_metadata(&path)
                    .ok()
                    .filter(|m| m.is_file() && m.len() <= 16 * 1024 * 1024)
                    .and_then(|_| active.sample(&path).ok());
                (active, sample)
            })
            .await?;
            sampler = Some(returned);
            tokio::time::sleep(Duration::from_millis(100)).await;
            let Some((duration, samples)) = result else {
                continue;
            };
            if end - duration < call.start {
                continue;
            }
            for (index, vector) in samples {
                let start = end - duration + index * 10000;
                if windows
                    .last_key_value()
                    .is_some_and(|(&prev, _)| start < prev + 10000)
                {
                    continue;
                }
                if let Some(v) = unit(vector) {
                    windows.insert(start, v);
                }
            }
        }
        if !windows.is_empty() {
            cache.insert(id, Evidence { call, windows });
        }
    }
    let next = reconcile(cache);
    if let Ok(mut current) = labels.0.write() {
        *current = next;
    }
    Ok(())
}

pub async fn run(
    db: Arc<DatabaseManager>,
    root: PathBuf,
    policy: HistoryAccessPolicy,
    labels: VoiceLabels,
    mut preference: watch::Receiver<Option<String>>,
) {
    loop {
        let owner = preference.borrow_and_update().clone();
        let process = async {
            let Some(owner) = owner else {
                return std::future::pending::<()>().await;
            };
            let mut ended =
                screenpipe_events::subscribe_to_event::<serde_json::Value>("meeting_ended");
            let mut cache = HashMap::new();
            loop {
                tokio::time::sleep(Duration::from_secs(15)).await;
                if refresh(&db, &root, &policy, &owner, &mut cache, &labels)
                    .await
                    .is_err()
                {
                    tracing::debug!("Voice matching deferred");
                }
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_secs(86400)) => (),
                    Some(_) = ended.next() => (),
                }
            }
        };
        tokio::select! {
            _ = process => break,
            changed = preference.changed() => {
                if let Ok(mut current) = labels.0.write() {current.clear();}
                if changed.is_err() {break;}
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn evidence(start: i64, guests: &[&str], n: i64) -> Evidence {
        Evidence {
            call: Call {
                start,
                end: start + 90000,
                attendees: format!("owner,{}", guests.join(",")),
                guests: guests.iter().map(|s| s.to_string()).collect(),
            },
            windows: (0..n).map(|i| (start + i * 10000, vec![1., 0.])).collect(),
        }
    }

    #[test]
    fn enrollment_and_group_matches_require_independent_evidence() {
        let mut calls = HashMap::from([
            (1, evidence(0, &["a"], 4)),
            (2, evidence(100000, &["a", "b"], 6)),
        ]);
        assert!(reconcile(&calls).is_empty());
        calls.insert(1, evidence(0, &["a"], 5));
        calls.insert(3, evidence(200000, &["a", "c"], 4));
        calls.insert(4, evidence(300000, &["b", "c"], 6));
        let result = reconcile(&calls);
        assert_eq!(result.len(), 1);
        assert_eq!(result[&2].names.len(), 6);
        calls.remove(&1);
        assert!(reconcile(&calls).is_empty());
    }

    #[test]
    fn rejects_off_roster_winner_ambiguous_neighbors_and_bad_profiles() {
        assert!(roster("x, y", "z").is_none());
        assert!(roster("x, y, y", "x").is_none());
        assert_eq!(roster("X, y", "x").unwrap(), ["y"]);
        assert!(unit(vec![f32::NAN]).is_none());
        let profiles = Profiles::from([("a".into(), vec![1., 0.]), ("b".into(), vec![0.8, 0.6])]);
        assert_eq!(identify(&[1., 0.], &profiles, &["b".into()]), None);
        assert_eq!(
            identify(&[0.95, 0.31], &profiles, &["a".into(), "b".into()]),
            None
        );
        assert_eq!(identify(&[0., 1.], &profiles, &["b".into()]), None);
    }

    #[test]
    fn suggestions_stay_inside_matching_windows_and_preserve_manual_names() {
        let labels = VoiceLabels::default();
        *labels.0.write().unwrap() = reconcile(&HashMap::from([
            (1, evidence(0, &["a"], 5)),
            (2, evidence(100000, &["a", "b"], 6)),
        ]));
        let m:MeetingRecord = serde_json::from_value(serde_json::json!({
            "id":2,"meeting_start":"1970-01-01T00:01:40Z","meeting_end":"1970-01-01T00:03:10Z",
            "attendees":"owner,a,b","meeting_app":"Meet","detection_source":"calendar","created_at":""
        })).unwrap();
        let row:MeetingTranscriptSegment = serde_json::from_value(serde_json::json!({
            "id":1,"meetingId":2,"source":"live","provider":"test","itemId":"1","deviceName":"Meeting Tap",
            "deviceType":"output","speakerName":"speaker 1","sessionSpeakerId":"same","transcript":"hello",
            "capturedAt":"1970-01-01T00:01:45Z","createdAt":""
        })).unwrap();
        let mut rows = vec![row; 5];
        rows[1].speaker_id = Some(7);
        rows[2].speaker_name = Some("Manual".into());
        rows[3].device_type = "input".into();
        rows[4].captured_at = "1970-01-01T00:02:55Z".into();
        labels.apply(&m, &mut rows, &HistoryAccessPolicy::last_24_hours());
        assert_eq!(rows[0].speaker_name.as_deref(), Some("speaker 1"));
        labels.apply(&m, &mut rows, &HistoryAccessPolicy::unrestricted());
        assert_eq!(
            rows.iter()
                .map(|r| r.speaker_name.as_deref().unwrap())
                .collect::<Vec<_>>(),
            ["a", "speaker 1", "Manual", "speaker 1", "speaker 1"]
        );
    }

    #[tokio::test]
    async fn selects_only_meeting_tap_files_in_range() {
        let db = DatabaseManager::new("sqlite::memory:", Default::default())
            .await
            .unwrap();
        for channel in [
            "Meeting Tap (output)",
            "Meeting Tap (input)",
            "System (output)",
        ] {
            db.insert_audio_chunk(
                &format!("/data/{channel}_1970-01-01_00-00-30.mp4"),
                DateTime::from_timestamp(30, 0),
            )
            .await
            .unwrap();
        }
        let paths = files(&db, &evidence(0, &["a"], 0).call).await.unwrap();
        assert_eq!(paths.len(), 1);
        assert_eq!(paths[0].0, 30000);
    }
}

/// Optional local replay. Pipe JSON tuples (start, end, pseudonymous
/// comma-separated roster including "owner", file paths) into the test
/// executable. Keep recordings out of fixtures and report only counts.
#[tokio::test]
#[ignore = "requires a private local replay manifest on stdin"]
async fn replay_voice_matches() {
    type Fixture = (DateTime<Utc>, DateTime<Utc>, String, Vec<PathBuf>);
    let calls: Vec<Fixture> = serde_json::from_reader(std::io::stdin()).unwrap();
    let root = calls[0].3[0].parent().unwrap().to_owned();
    let db = DatabaseManager::new("sqlite::memory:", Default::default())
        .await
        .unwrap();
    for (start, end, roster, paths) in calls {
        let id = db
            .insert_meeting_with_calendar_at("Meet", "calendar", None, Some(&roster), None, start)
            .await
            .unwrap();
        db.end_meeting(id, &end.to_rfc3339(), None).await.unwrap();
        for path in paths {
            let at = NaiveDateTime::parse_from_str(
                path.file_name().unwrap().to_str().unwrap(),
                "Meeting Tap (output)_%Y-%m-%d_%H-%M-%S.mp4",
            )
            .unwrap();
            db.insert_audio_chunk(path.to_str().unwrap(), Some(at.and_utc()))
                .await
                .unwrap();
        }
    }
    let labels = VoiceLabels::default();
    let mut cache = HashMap::new();
    refresh(
        &db,
        &root,
        &HistoryAccessPolicy::unrestricted(),
        "owner",
        &mut cache,
        &labels,
    )
    .await
    .unwrap();
    let result = labels.0.read().unwrap();
    for group in [false, true] {
        let matched: Vec<_> = result
            .values()
            .filter(|e| (e.call.guests.len() > 1) == group)
            .collect();
        let total = cache
            .values()
            .filter(|e| (e.call.guests.len() > 1) == group)
            .count();
        let windows: usize = matched.iter().map(|e| e.names.len()).sum();
        println!(
            "group={group} usable={total} matched={} windows={windows}",
            matched.len()
        );
    }
    assert!(!result.is_empty());
}
