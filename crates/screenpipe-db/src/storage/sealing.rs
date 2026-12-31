// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use super::{
    checked_path, codec, storage_error, sync_directory, FramePayload, HybridStorage, Projection,
};
use crate::DatabaseManager;
use screenpipe_sqlite_coordinator::SqliteWritePool;
use sqlx::{Row, SqlitePool};
use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, Instant};

const IDLE_POLL: Duration = Duration::from_secs(5);
const MIN_COOLDOWN: Duration = Duration::from_millis(50);
const MAX_COOLDOWN: Duration = Duration::from_secs(60);

impl DatabaseManager {
    pub(crate) async fn strip_archived_frame_details(
        &self,
        start: chrono::DateTime<chrono::Utc>,
        end: chrono::DateTime<chrono::Utc>,
    ) -> Result<u64, sqlx::Error> {
        if self.storage.is_none() {
            return Ok(0);
        }
        let mut count = 0;
        loop {
            let rows=sqlx::query("SELECT f.id,p.policy,p.completed_surfaces FROM frames f JOIN frame_payloads p ON p.frame_id=f.id WHERE f.timestamp BETWEEN ? AND ? AND f.payload_detail_present=1 ORDER BY f.id LIMIT 128")
                .bind(start).bind(end).fetch_all(&self.pool).await?;
            if rows.is_empty() {
                break;
            }
            let ids: Vec<i64> = rows.iter().map(|r| r.get("id")).collect();
            let mut payloads = self.frame_payloads(&ids, Projection::All).await?;
            for row in rows {
                let mut payload = payloads
                    .remove(&row.get("id"))
                    .ok_or_else(|| storage_error("retention frame disappeared; retry"))?;
                payload.accessibility_tree_json = None;
                payload.text_json = None;
                if !self
                    .replace_frame_payload(
                        &payload,
                        row.get("policy"),
                        row.get::<i64, _>("completed_surfaces") as u8 | 12,
                        None,
                        None,
                    )
                    .await?
                {
                    return Err(storage_error("retention generation changed; retry"));
                }
                count += 1;
            }
        }
        Ok(count)
    }

    pub async fn set_frame_privacy_policy(
        &self,
        policy: &super::PrivacyPolicy,
    ) -> Result<(), sqlx::Error> {
        let Some(storage) = &self.storage else {
            return Ok(());
        };
        if policy.required_surfaces & !63 != 0
            || (policy.required_surfaces != 0 && policy.identity.is_empty())
        {
            return Err(storage_error("invalid privacy policy"));
        }
        let current: (String, i64) =
            sqlx::query_as("SELECT policy,required_surfaces FROM storage_metadata")
                .fetch_one(&self.pool)
                .await?;
        if current == (policy.identity.clone(), policy.required_surfaces as i64) {
            storage
                .privacy_ready
                .store(true, std::sync::atomic::Ordering::Release);
            return Ok(());
        }
        let mut tx = self.begin_immediate_with_retry().await?;
        sqlx::query("UPDATE storage_metadata SET policy=?,required_surfaces=?,revision=revision+1")
            .bind(&policy.identity)
            .bind(policy.required_surfaces as i64)
            .execute(&mut **tx.conn())
            .await?;
        sqlx::query("UPDATE frame_payloads SET policy=?,completed_surfaces=0,attempts=0,retry_at=NULL,last_error=NULL").bind(&policy.identity).execute(&mut **tx.conn()).await?;
        tx.commit().await?;
        storage
            .privacy_ready
            .store(true, std::sync::atomic::Ordering::Release);
        Ok(())
    }

    pub async fn seal_frame_payloads(&self) -> Result<usize, sqlx::Error> {
        let Some(storage) = &self.storage else {
            return Ok(0);
        };
        storage
            .seal_once(&self.pool, &self.coordinated_writer(), None)
            .await
    }

    pub async fn reclaim_frame_payloads(&self) -> Result<usize, sqlx::Error> {
        let Some(storage) = &self.storage else {
            return Ok(0);
        };
        storage
            .reclaim_once(&self.pool, &self.coordinated_writer())
            .await
    }

    /// Generation compare-and-swap for late OCR, privacy and detail retention.
    /// Detection and payload reading complete before this acquires the writer.
    pub async fn replace_frame_payload(
        &self,
        payload: &FramePayload,
        policy: &str,
        completed_surfaces: u8,
        window_name: Option<&str>,
        browser_url: Option<&str>,
    ) -> Result<bool, sqlx::Error> {
        self.replace_frame_payload_with_release(
            payload,
            policy,
            completed_surfaces,
            window_name,
            browser_url,
            None,
        )
        .await
    }

    pub(crate) async fn replace_frame_payload_with_release(
        &self,
        payload: &FramePayload,
        policy: &str,
        completed_surfaces: u8,
        window_name: Option<&str>,
        browser_url: Option<&str>,
        release: Option<(
            &crate::privacy_release::ReleaseJob,
            &std::collections::BTreeMap<String, Option<String>>,
        )>,
    ) -> Result<bool, sqlx::Error> {
        let Some(storage) = &self.storage else {
            return Err(storage_error("replacement requires hybrid storage"));
        };
        let mut tx = self.begin_immediate_with_retry().await?;
        if let Some((job, _)) = release {
            let current:(String,i64,bool)=sqlx::query_as("SELECT identity,COALESCE((SELECT revision FROM _privacy_release WHERE kind=? AND id=? AND policy IS NULL),-1),text_required FROM _privacy_policy WHERE id=1").bind(&job.kind).bind(&job.id).fetch_one(&mut **tx.conn()).await?;
            if current != (job.policy.clone(), job.revision, true) {
                return Ok(false);
            }
        }
        let row = sqlx::query("SELECT p.generation,p.state,p.file_id,p.bytes,m.policy,m.staging_bytes FROM frame_payloads p CROSS JOIN storage_metadata m WHERE p.frame_id=?")
            .bind(payload.id).fetch_optional(&mut **tx.conn()).await?;
        let Some(row) = row else {
            tx.rollback().await?;
            return Ok(false);
        };
        if row.get::<i64, _>("generation") != payload.generation
            || row.get::<&str, _>("policy") != policy
        {
            tx.rollback().await?;
            return Ok(false);
        }
        let prior_bytes = if row.get::<&str, _>("state") == "staged" {
            storage
                .descriptor
                .budget
                .staged_frame_bytes(row.get::<i64, _>("bytes") as usize) as i64
        } else {
            0
        };
        let next_bytes = row.get::<i64, _>("staging_bytes") - prior_bytes
            + storage
                .descriptor
                .budget
                .staged_frame_bytes(payload.bytes()) as i64;
        let old_file: Option<String> = row.try_get("file_id")?;
        sqlx::query(
            "UPDATE storage_metadata SET maintenance=1,revision=revision+1,staging_bytes=?",
        )
        .bind(next_bytes)
        .execute(&mut **tx.conn())
        .await?;
        sqlx::query("UPDATE frames SET full_text=?,accessibility_text=?,accessibility_tree_json=?,text_json=?,window_name=COALESCE(?,window_name),browser_url=COALESCE(?,browser_url),payload_full_text_length=length(COALESCE(?,'')),payload_accessibility_length=length(COALESCE(?,'')),payload_full_text_present=? IS NOT NULL,payload_accessibility_present=? IS NOT NULL,payload_detail_present=? IS NOT NULL OR ? IS NOT NULL WHERE id=?")
            .bind(&payload.full_text).bind(&payload.accessibility_text).bind(&payload.accessibility_tree_json).bind(&payload.text_json)
            .bind(window_name).bind(browser_url).bind(&payload.full_text).bind(&payload.accessibility_text)
            .bind(&payload.full_text).bind(&payload.accessibility_text).bind(&payload.accessibility_tree_json).bind(&payload.text_json).bind(payload.id)
            .execute(&mut **tx.conn()).await?;
        if let Some((_, values)) = release {
            sqlx::query("UPDATE frames SET app_name=?,document_path=? WHERE id=?")
                .bind(&values["app_name"])
                .bind(&values["document_path"])
                .bind(payload.id)
                .execute(&mut **tx.conn())
                .await?;
        }
        sqlx::query("UPDATE frame_payloads SET generation=generation+1,state='staged',file_id=NULL,bytes=?,policy=?,completed_surfaces=?,attempts=0,retry_at=NULL,last_error=NULL WHERE frame_id=?")
            .bind(payload.bytes() as i64).bind(policy).bind(completed_surfaces as i64).bind(payload.id).execute(&mut **tx.conn()).await?;
        sqlx::query("UPDATE frames SET full_text_redacted_at=CASE WHEN (?1&1)!=0 THEN strftime('%s','now') END,accessibility_redacted_at=CASE WHEN (?1&2)!=0 THEN strftime('%s','now') END,accessibility_tree_redacted_at=CASE WHEN (?1&4)!=0 THEN strftime('%s','now') END,text_json_redacted_at=CASE WHEN (?1&8)!=0 THEN strftime('%s','now') END,window_name_redacted_at=CASE WHEN (?1&16)!=0 THEN strftime('%s','now') END,browser_url_redacted_at=CASE WHEN (?1&32)!=0 THEN strftime('%s','now') END WHERE id=?2")
            .bind(completed_surfaces as i64).bind(payload.id).execute(&mut **tx.conn()).await?;
        sqlx::query("DELETE FROM frames_fts WHERE rowid=?")
            .bind(payload.id)
            .execute(&mut **tx.conn())
            .await?;
        sqlx::query("INSERT INTO frames_fts(rowid,full_text,app_name,window_name,browser_url) SELECT id,full_text,COALESCE(app_name,''),COALESCE(window_name,''),COALESCE(browser_url,'') FROM frames WHERE id=? AND full_text IS NOT NULL AND full_text != ''")
            .bind(payload.id).execute(&mut **tx.conn()).await?;
        sqlx::query("UPDATE payload_files SET state='dirty' WHERE id=?")
            .bind(old_file)
            .execute(&mut **tx.conn())
            .await?;
        sqlx::query("UPDATE storage_metadata SET maintenance=0")
            .execute(&mut **tx.conn())
            .await?;
        if let Some((job, _)) = release {
            crate::privacy_release::certify(&mut **tx.conn(), job).await?;
        }
        tx.commit().await?;
        Ok(true)
    }
}

impl HybridStorage {
    pub fn spawn_maintenance(
        self: &Arc<Self>,
        pool: SqlitePool,
        writer: SqliteWritePool,
        shutdown: tokio_util::sync::CancellationToken,
    ) {
        let storage = Arc::clone(self);
        tokio::spawn(async move {
            let governor = screenpipe_resource::ResourceGovernor::global();
            tokio::select! {
                _ = shutdown.cancelled() => return,
                _ = tokio::time::sleep(IDLE_POLL) => {}
            }
            let mut scan_from = i64::MIN;
            loop {
                // Capture never takes this background lane. Keep archival
                // bounded and share the CPU budget with redaction/indexing.
                let waiting = Instant::now();
                let cpu_permit = tokio::select! {
                    _ = shutdown.cancelled() => break,
                    permit = governor.acquire_background_cpu() => permit,
                };
                let cpu_wait = waiting.elapsed();
                let started = Instant::now();
                let mut archived = 0;
                let mut scanning = false;
                // An in-flight file job retains ownership until it either
                // publishes or leaves its durable reservation for restart.
                if storage
                    .privacy_ready
                    .load(std::sync::atomic::Ordering::Acquire)
                {
                    match storage
                        .seal_once(&pool, &writer, Some(&mut scan_from))
                        .await
                    {
                        Ok(rows) => {
                            archived = rows;
                            // A page of pending checks is not an idle queue.
                            // Keep yielding to the governor between pages.
                            scanning = scan_from != i64::MIN;
                        }
                        Err(error) => tracing::warn!(%error,"frame storage sealing deferred"),
                    }
                }
                if shutdown.is_cancelled() {
                    break;
                }
                let reclaimed = match storage.reclaim_once(&pool, &writer).await {
                    Ok(files) => files,
                    Err(error) => {
                        tracing::warn!(%error,"frame storage reclamation deferred");
                        0
                    }
                };
                let worked = started.elapsed();
                let sample = cpu_permit.finish(worked, MIN_COOLDOWN, MAX_COOLDOWN);
                let busy = scanning || archived != 0 || reclaimed != 0;
                let delay = if busy { sample.cooldown } else { IDLE_POLL };
                tracing::debug!(
                    archived_rows = archived,
                    reclaimed_files = reclaimed,
                    cpu_wait_ms = cpu_wait.as_millis(),
                    worked_ms = worked.as_millis(),
                    cooldown_ms = delay.as_millis(),
                    active_cpu_percent = sample.active_cpu_percent,
                    "storage maintenance batch"
                );
                // Successful work continues after its measured CPU cooldown;
                // only an idle/failed pass gets the full polling backoff.
                // Hold the shared CPU permit through a busy cooldown, just as
                // the redactor does, but release it before idle polling.
                let _cooling = busy.then_some(cpu_permit);
                tokio::select! {
                    _ = shutdown.cancelled() => break,
                    _ = tokio::time::sleep(delay) => {}
                }
            }
        });
    }

    pub async fn seal_once(
        self: &Arc<Self>,
        pool: &SqlitePool,
        writer: &SqliteWritePool,
        mut scan_from: Option<&mut i64>,
    ) -> Result<usize, sqlx::Error> {
        super::diagnostics::stage("waiting_for_frame_sealer");
        let mut next = self.file_job.lock().await;
        let tables = 1 + if self.has_bulk() {
            super::bulk::TABLES.len()
        } else {
            0
        };
        // One bounded job per call, rotating even after an error. Empty or
        // privacy-blocked tables cannot hide ready work later in the cycle.
        for _ in 0..tables {
            let turn = *next;
            *next = (turn + 1) % tables;
            let started = Instant::now();
            let (table, result) = if turn == 0 {
                (
                    "frames",
                    self.seal_frame_page(pool, writer, scan_from.as_deref_mut())
                        .await,
                )
            } else {
                let table = &super::bulk::TABLES[turn - 1];
                (table.name, self.seal_bulk_table(pool, writer, table).await)
            };
            tracing::debug!(
                table,
                rows = result.as_ref().ok().copied(),
                failed = result.is_err(),
                elapsed_ms = started.elapsed().as_millis(),
                "storage archival turn"
            );
            if !matches!(result, Ok(0)) {
                return result;
            }
        }
        Ok(0)
    }

    pub(super) async fn seal_frames(
        self: &Arc<Self>,
        pool: &SqlitePool,
        writer: &SqliteWritePool,
    ) -> Result<usize, sqlx::Error> {
        self.seal_frame_page(pool, writer, None).await
    }

    async fn seal_frame_page(
        self: &Arc<Self>,
        pool: &SqlitePool,
        writer: &SqliteWritePool,
        scan_from: Option<&mut i64>,
    ) -> Result<usize, sqlx::Error> {
        super::diagnostics::batch("frames", None, None, None, None);
        super::diagnostics::stage("selecting_staged_frames");
        let (ids, bytes) = frame_candidates(pool, &self.descriptor.budget, scan_from).await?;
        if ids.is_empty() {
            return Ok(0);
        }
        super::diagnostics::batch(
            "frames",
            ids.first().copied(),
            ids.last().copied(),
            Some(ids.len() as u64),
            Some(bytes as u64),
        );
        super::diagnostics::stage("reading_frame_payloads");
        // Ordinary captures must not invalidate a read of older frames.
        // Reuse request snapshots, retaining deletion/privacy revocation.
        let payloads: Vec<_> = super::snapshot::run(self, pool, self.read_for_archive(pool, &ids))
            .await??
            .into_values()
            .collect();
        self.publish(pool, writer, payloads, None).await
    }

    async fn publish(
        self: &Arc<Self>,
        pool: &SqlitePool,
        writer: &SqliteWritePool,
        rows: Vec<FramePayload>,
        replaces: Option<&str>,
    ) -> Result<usize, sqlx::Error> {
        if rows.is_empty() {
            return Ok(0);
        }
        let required: (String, i64) =
            sqlx::query_as("SELECT policy,required_surfaces FROM storage_metadata")
                .fetch_one(pool)
                .await?;
        if fs2::available_space(&self.root)?
            < self.descriptor.budget.disk_reserve_bytes
                + self.descriptor.budget.file_bytes as u64 * 2
        {
            return Err(storage_error("temporary disk reserve reached"));
        }
        let id = uuid::Uuid::new_v4().to_string();
        let base = self
            .descriptor
            .payloads
            .join(codec::SCHEMA_VERSION.to_string())
            .join(chrono::Utc::now().format("%Y-%m-%d").to_string())
            .join(&id);
        let search = base.join("search.parquet");
        let detail = base.join("detail.parquet");
        {
            super::diagnostics::stage("reserving_frame_archive");
            let permit = writer.lock().await?;
            sqlx::query("INSERT INTO payload_files(id,search_path,detail_path,schema_version,state,row_count) VALUES(?,?,?,?,'encoding',?)")
                .bind(&id).bind(search.to_string_lossy().as_ref()).bind(detail.to_string_lossy().as_ref()).bind(codec::SCHEMA_VERSION as i64).bind(rows.len() as i64).execute(permit.pool()).await?;
        }
        super::faults::checkpoint("seal_reserved");
        let directory = checked_path(&self.root, &base)?;
        std::fs::create_dir_all(&directory)?;
        let search_file = checked_path(&self.root, &search)?;
        let detail_file = checked_path(&self.root, &detail)?;
        let encode_rows = rows.clone();
        let budget = self.descriptor.budget.clone();
        super::diagnostics::stage("waiting_for_frame_encoder");
        let decoder = Arc::clone(&self.decoder)
            .acquire_owned()
            .await
            .map_err(|_| sqlx::Error::PoolClosed)?;
        let job_lease = Arc::clone(&self.leases).read_owned().await;
        super::diagnostics::stage("encoding_and_verifying_frames");
        let (search_hash, detail_hash) = tokio::task::spawn_blocking(move || {
            let _job_lease = job_lease;
            let _decoder = decoder;
            let a = codec::write(&search_file, &encode_rows, Projection::Search, &budget)?;
            let b = codec::write(&detail_file, &encode_rows, Projection::Detail, &budget)?;
            let search_rows = codec::read(&search_file, Projection::Search, &a, &budget)?;
            let detail_rows = codec::read(&detail_file, Projection::Detail, &b, &budget)?;
            if search_rows.len() != encode_rows.len() || detail_rows.len() != encode_rows.len() {
                return Err(storage_error("encoded row count mismatch"));
            }
            for ((source, text), detail) in encode_rows.iter().zip(search_rows).zip(detail_rows) {
                let combined = FramePayload {
                    accessibility_tree_json: detail.accessibility_tree_json,
                    text_json: detail.text_json,
                    ..text
                };
                if &combined != source {
                    return Err(storage_error("encoded record parity mismatch"));
                }
            }
            Ok::<_, sqlx::Error>((a, b))
        })
        .await
        .map_err(storage_error)??;
        super::diagnostics::stage("syncing_frame_archive");
        let mut ancestor = directory.as_path();
        loop {
            sync_directory(ancestor)?;
            if ancestor == self.root {
                break;
            }
            ancestor = ancestor
                .parent()
                .ok_or_else(|| storage_error("invalid payload directory"))?;
        }
        super::faults::checkpoint("seal_files_synced");
        super::diagnostics::stage("publishing_frame_archive");
        let permit = writer.lock().await?;
        let mut tx = permit.pool().begin().await?;
        let current: (String, i64) =
            sqlx::query_as("SELECT policy,required_surfaces FROM storage_metadata")
                .fetch_one(&mut *tx)
                .await?;
        let mut valid = current == required;
        for row in &rows {
            let current: Option<(i64,String,Option<String>,String,i64)> = sqlx::query_as("SELECT generation,state,file_id,policy,completed_surfaces FROM frame_payloads WHERE frame_id=?")
                .bind(row.id).fetch_optional(&mut *tx).await?;
            valid &= current.is_some_and(|(generation, state, file, policy, completed)| {
                generation == row.generation
                    && policy == required.0
                    && completed & required.1 == required.1
                    && match replaces {
                        Some(old) => state == "sealed" && file.as_deref() == Some(old),
                        None => state == "staged",
                    }
            });
        }
        if !valid {
            sqlx::query("UPDATE payload_files SET state='retired' WHERE id=?")
                .bind(&id)
                .execute(&mut *tx)
                .await?;
            tx.commit().await?;
            return Ok(0);
        }
        sqlx::query("UPDATE payload_files SET state='published',search_checksum=?,detail_checksum=? WHERE id=?")
            .bind(search_hash).bind(detail_hash).bind(&id).execute(&mut *tx).await?;
        sqlx::query("UPDATE storage_metadata SET maintenance=1")
            .execute(&mut *tx)
            .await?;
        for row in &rows {
            sqlx::query("UPDATE frame_payloads SET state='sealed',file_id=?,archive_writer_version=? WHERE frame_id=?")
                .bind(&id).bind(env!("CARGO_PKG_VERSION")).bind(row.id).execute(&mut *tx).await?;
            if replaces.is_none() {
                sqlx::query("UPDATE frames SET full_text=NULL,accessibility_text=NULL,accessibility_tree_json=NULL,text_json=NULL WHERE id=?")
                    .bind(row.id).execute(&mut *tx).await?;
            }
        }
        let freed = if replaces.is_none() {
            rows.iter().map(|r| r.bytes() as i64).sum()
        } else {
            0
        };
        sqlx::query("UPDATE storage_metadata SET maintenance=0,staging_bytes=staging_bytes-?")
            .bind(freed)
            .execute(&mut *tx)
            .await?;
        if let Some(old) = replaces {
            sqlx::query("UPDATE payload_files SET state='retired' WHERE id=? AND NOT EXISTS(SELECT 1 FROM frame_payloads WHERE file_id=?)")
                .bind(old).bind(old).execute(&mut *tx).await?;
        }
        super::faults::checkpoint("seal_before_commit");
        super::diagnostics::stage("committing_frame_archive");
        tx.commit().await?;
        super::faults::checkpoint("seal_committed");
        Ok(rows.len())
    }

    pub async fn reclaim_once(
        self: &Arc<Self>,
        pool: &SqlitePool,
        writer: &SqliteWritePool,
    ) -> Result<usize, sqlx::Error> {
        let _job = self.file_job.lock().await;
        let bulk_removed = self.reclaim_bulk(pool, writer).await?;
        let dirty: Option<String> =
            sqlx::query_scalar("SELECT id FROM payload_files WHERE state='dirty' LIMIT 1")
                .fetch_optional(pool)
                .await?;
        if let Some(id) = dirty {
            let ids: Vec<i64> = sqlx::query_scalar(
                "SELECT frame_id FROM frame_payloads WHERE file_id=? ORDER BY frame_id",
            )
            .bind(&id)
            .fetch_all(pool)
            .await?;
            if !ids.is_empty() {
                let rows = super::snapshot::run(self, pool, self.read(pool, &ids, Projection::All))
                    .await??
                    .into_values()
                    .collect();
                self.publish(pool, writer, rows, Some(&id)).await?;
            }
        }
        {
            let permit = writer.lock().await?;
            sqlx::query("UPDATE payload_files SET state='retired' WHERE state IN ('dirty','encoding') AND NOT EXISTS(SELECT 1 FROM frame_payloads WHERE file_id=payload_files.id)")
                .execute(permit.pool()).await?;
        }
        // No waiter is queued: a reader can acquire another pin while holding
        // its existing pin. Cleanup tries again after those operations drain.
        let permit = writer.lock().await?;
        let retired = sqlx::query(
            "SELECT id,search_path,detail_path FROM payload_files WHERE state='retired' AND NOT EXISTS(SELECT 1 FROM frame_payloads WHERE file_id=payload_files.id) LIMIT 32",
        )
        .fetch_all(permit.pool())
        .await?;
        let mut removed = bulk_removed;
        {
            let Ok(_leases) = Arc::clone(&self.leases).try_write_owned() else {
                return Ok(removed);
            };
            if self.sql_readers_active() {
                return Ok(removed);
            }
            super::faults::checkpoint("files_retired");
            for row in &retired {
                for column in ["search_path", "detail_path"] {
                    let relative: &str = row.try_get(column)?;
                    let path = self.payload_path(Path::new(relative))?;
                    match std::fs::remove_file(&path) {
                        Ok(()) => sync_directory(path.parent().unwrap())?,
                        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                        Err(e) => return Err(e.into()),
                    }
                }
            }
        }
        for row in retired {
            super::faults::checkpoint("files_unlinked");
            sqlx::query("DELETE FROM payload_files WHERE id=? AND state='retired'")
                .bind(row.get::<&str, _>("id"))
                .execute(permit.pool())
                .await?;
            removed += 1;
        }
        Ok(removed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_stale_member_retires_the_entire_file_pair() {
        let root = tempfile::tempdir().unwrap();
        let db = DatabaseManager::new_hybrid(root.path(), Default::default(), Default::default())
            .await
            .unwrap();
        db.execute_raw_sql_write("INSERT INTO frames(id,timestamp,full_text) VALUES(1,'2026-09-11','first'),(2,'2026-09-11','second')").await.unwrap();
        let rows = db
            .frame_payloads(&[1, 2], Projection::All)
            .await
            .unwrap()
            .into_values()
            .collect();
        db.execute_raw_sql_write("UPDATE frames SET full_text='current' WHERE id=1")
            .await
            .unwrap();
        let count = db
            .storage
            .as_ref()
            .unwrap()
            .publish(&db.pool, &db.coordinated_writer(), rows, None)
            .await
            .unwrap();
        assert_eq!(count, 0);
        assert_eq!(
            sqlx::query_scalar::<_, i64>(
                "SELECT count(*) FROM frame_payloads WHERE state='staged'"
            )
            .fetch_one(&db.pool)
            .await
            .unwrap(),
            2
        );
        assert_eq!(db.reclaim_frame_payloads().await.unwrap(), 1);
        assert_eq!(
            db.frame_payloads(&[1], Projection::Search).await.unwrap()[&1].text(),
            "current"
        );
        db.close().await;
    }
}

// Bound metadata reads per background turn, even when no frame is eligible.
// Explicit drains and migration need zero to mean exhausted, so don't page them.
const SCAN_ROWS: i64 = 16_384;

async fn frame_candidates(
    pool: &SqlitePool,
    budget: &super::StorageBudget,
    scan_from: Option<&mut i64>,
) -> Result<(Vec<i64>, usize), sqlx::Error> {
    // Two index seeks instead of counting 16K rows before every batch.
    // Anchor each bounded ID range at an actual staged row to skip gaps.
    let (start, end, mut next) = if let Some(&cursor) = scan_from.as_deref() {
        let bounds: (Option<i64>, Option<i64>) = sqlx::query_as(
            "SELECT (SELECT frame_id FROM frame_payloads WHERE state='staged' AND frame_id>=? ORDER BY frame_id LIMIT 1),
                    (SELECT frame_id FROM frame_payloads WHERE state='staged' ORDER BY frame_id DESC LIMIT 1)"
        ).bind(cursor).fetch_one(pool).await?;
        let (Some(first), Some(last)) = bounds else {
            if let Some(cursor) = scan_from {
                *cursor = i64::MIN;
            }
            return Ok((Vec::new(), 0));
        };
        let end = first.saturating_add(SCAN_ROWS - 1);
        (first, end, if end < last { end + 1 } else { i64::MIN })
    } else {
        (i64::MIN, i64::MAX, i64::MIN)
    };
    let rows: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT p.frame_id,p.bytes FROM frame_payloads p CROSS JOIN storage_metadata m
         WHERE p.state='staged' AND p.frame_id BETWEEN ? AND ? AND p.bytes<=?
         AND p.policy=m.policy AND (p.completed_surfaces & m.required_surfaces)=m.required_surfaces
         ORDER BY p.frame_id LIMIT ?",
    )
    .bind(start)
    .bind(end)
    .bind(budget.record_bytes as i64)
    .bind(budget.file_rows as i64)
    .fetch_all(pool)
    .await?;
    let mut ids = Vec::new();
    let mut bytes = 0;
    let full = rows.len() == budget.file_rows;
    for (id, size) in rows {
        if !ids.is_empty() && bytes + size as usize > budget.file_bytes {
            next = id;
            break;
        }
        ids.push(id);
        bytes += size as usize;
        if full {
            next = id.wrapping_add(1);
        }
    }
    // This is a scheduling hint only. Wrap to revisit newly cleared records,
    // concurrent changes, and failed publishes. Never mark a row processed here.
    if let Some(cursor) = scan_from {
        *cursor = next;
    }
    Ok((ids, bytes))
}

#[cfg(test)]
mod backlog_tests {
    use super::{frame_candidates, SCAN_ROWS};
    use crate::storage::StorageBudget;

    #[tokio::test]
    async fn bounded_scan_wraps_and_preserves_file_limits() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::raw_sql("CREATE TABLE storage_metadata(policy TEXT,required_surfaces INTEGER);
            INSERT INTO storage_metadata VALUES('current',31);
            CREATE TABLE frame_payloads(frame_id INTEGER PRIMARY KEY, state TEXT, bytes INTEGER,policy TEXT,completed_surfaces INTEGER);
            CREATE INDEX frame_payloads_staging ON frame_payloads(state,frame_id);")
            .execute(&pool).await.unwrap();
        sqlx::query(
            "WITH RECURSIVE f(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM f WHERE i<?)
            INSERT INTO frame_payloads SELECT 3*i,'staged',10,'current',0 FROM f",
        )
        .bind(SCAN_ROWS)
        .execute(&pool)
        .await
        .unwrap();
        sqlx::raw_sql(
            "INSERT INTO frame_payloads VALUES
            (100001,'staged',10,'old',63),(100002,'staged',100,'current',31),
            (100003,'staged',10,'current',31),(100004,'staged',10,'current',63);",
        )
        .execute(&pool)
        .await
        .unwrap();
        let mut budget = StorageBudget {
            record_bytes: 15,
            file_bytes: 15,
            ..Default::default()
        };
        let mut cursor = i64::MIN;
        assert!(frame_candidates(&pool, &budget, Some(&mut cursor))
            .await
            .unwrap()
            .0
            .is_empty());
        assert_eq!(cursor, 3 + SCAN_ROWS);
        // Two more partial ID ranges, then a large gap before the ready tail.
        for _ in 0..2 {
            assert!(frame_candidates(&pool, &budget, Some(&mut cursor))
                .await
                .unwrap()
                .0
                .is_empty());
        }
        assert_eq!(
            frame_candidates(&pool, &budget, None).await.unwrap(),
            (vec![100003], 10)
        );
        assert_eq!(
            frame_candidates(&pool, &budget, Some(&mut cursor))
                .await
                .unwrap(),
            (vec![100003], 10)
        );
        assert_eq!(cursor, 100004);
        sqlx::query("UPDATE frame_payloads SET completed_surfaces=31 WHERE frame_id IN (3,6)")
            .execute(&pool)
            .await
            .unwrap();
        assert_eq!(
            frame_candidates(&pool, &budget, Some(&mut cursor))
                .await
                .unwrap(),
            (vec![100004], 10)
        );
        assert_eq!(cursor, i64::MIN);
        budget.file_rows = 1;
        assert_eq!(
            frame_candidates(&pool, &budget, Some(&mut cursor))
                .await
                .unwrap(),
            (vec![3], 10)
        );
        assert_eq!(
            frame_candidates(&pool, &budget, Some(&mut cursor))
                .await
                .unwrap(),
            (vec![6], 10)
        );
    }

    #[tokio::test]
    async fn malformed_staged_text_stays_intact_while_neighbors_archive() {
        let root = tempfile::tempdir().unwrap();
        let db =
            crate::DatabaseManager::new_hybrid(root.path(), Default::default(), Default::default())
                .await
                .unwrap();
        db.execute_raw_sql_write(
            "INSERT INTO frames(id,timestamp,full_text) VALUES
          (1,'2026-09-11','one'),(2,'2026-09-11',CAST(X'FF' AS TEXT)),(3,'2026-09-11','three')",
        )
        .await
        .unwrap();
        use crate::storage::Projection;
        assert!(db
            .frame_payloads(&[1, 2, 3], Projection::All)
            .await
            .is_err());
        assert_eq!(db.seal_frame_payloads().await.unwrap(), 2);
        let bad: (String, String) = sqlx::query_as(
            "SELECT state,hex(full_text) FROM frames JOIN frame_payloads ON id=frame_id WHERE id=2",
        )
        .fetch_one(&db.pool)
        .await
        .unwrap();
        assert_eq!(bad, ("staged".into(), "FF".into()));
        db.close().await;
        let db = crate::DatabaseManager::new(
            root.path().join("db.sqlite").to_str().unwrap(),
            Default::default(),
        )
        .await
        .unwrap();
        assert!(db
            .frame_payloads(&[1, 2, 3], Projection::All)
            .await
            .is_err());
        let good = db.frame_payloads(&[1, 3], Projection::All).await.unwrap();
        assert_eq!(good[&1].full_text.as_deref(), Some("one"));
        assert_eq!(good[&3].full_text.as_deref(), Some("three"));
        db.close().await;
    }
}
