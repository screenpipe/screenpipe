// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use screenpipe_db::{
    storage::{MigrationOptions, PrivacyPolicy, Projection},
    DatabaseManager,
};
use screenpipe_redact::{
    worker::{Worker, WorkerConfig},
    Pipeline, TextRedactionPolicy,
};
use std::sync::Arc;

#[tokio::test]
async fn background_history_progresses_while_new_captures_arrive() {
    let root = tempfile::tempdir().unwrap();
    let db = Arc::new(
        DatabaseManager::new_hybrid(root.path(), Default::default(), Default::default())
            .await
            .unwrap(),
    );
    db.execute_raw_sql_write(
        "INSERT INTO frames(id,timestamp,full_text) VALUES(1,'2026-09-11','old@example.com')",
    )
    .await
    .unwrap();
    db.seal_frame_payloads().await.unwrap();
    let worker = Worker::new_with_writer(
        db.pool.clone(),
        db.coordinated_writer(),
        Arc::new(Pipeline::regex_only_with_policy(
            TextRedactionPolicy::from_labels(&["email".into()]),
        )),
        WorkerConfig::default(),
    )
    .with_frame_storage(Arc::clone(&db));
    for id in 2..=5 {
        db.execute_raw_sql_write(&format!("INSERT INTO frames(id,timestamp,full_text) VALUES({id},'2026-10-26','new@example.com')")).await.unwrap();
        assert_eq!(worker.process_hybrid_frames(1).await.unwrap(), 1);
    }
    let payload = db.frame_payloads(&[1], Projection::All).await.unwrap();
    assert!(
        !payload[&1]
            .full_text
            .as_deref()
            .unwrap()
            .contains("old@example.com"),
        "new captures starved archived background privacy work"
    );
    let captures: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM frames")
        .fetch_one(&db.pool)
        .await
        .unwrap();
    assert_eq!(captures, 5, "background work must retain every capture");
    db.close().await;
}

#[tokio::test]
async fn archived_history_and_malformed_json_use_generation_completion() {
    let root = tempfile::tempdir().unwrap();
    let db = Arc::new(
        DatabaseManager::new_hybrid(root.path(), Default::default(), MigrationOptions::default())
            .await
            .unwrap(),
    );
    let mut tx = db.begin_immediate_with_retry().await.unwrap();
    sqlx::query("INSERT INTO frames(id,timestamp,full_text,accessibility_text,accessibility_tree_json,text_json,window_name) VALUES(1,'2026-09-11','alice@example.com','alice@example.com','{\"text\":\"alice@example.com\"}','[{\"text\":\"alice@example.com\",\"left\":\"0.25\"}]','alice@example.com'),(2,'2026-09-11','bob@example.com',NULL,'{broken',NULL,NULL)").execute(&mut **tx.conn()).await.unwrap();
    tx.commit().await.unwrap();
    db.seal_frame_payloads().await.unwrap();
    let policy = TextRedactionPolicy::from_labels(&["email".to_owned()]);
    let worker = Worker::new_with_writer(
        db.pool.clone(),
        db.coordinated_writer(),
        Arc::new(Pipeline::regex_only_with_policy(policy)),
        WorkerConfig::default(),
    )
    .with_frame_storage(Arc::clone(&db));
    assert_eq!(worker.process_hybrid_frames(16).await.unwrap(), 1);
    let payloads = db.frame_payloads(&[1, 2], Projection::All).await.unwrap();
    let first = serde_json::to_string(&payloads[&1]).unwrap();
    assert!(!first.contains("alice@example.com"));
    assert!(first.contains("0.25"));
    assert_eq!(payloads[&2].full_text.as_deref(), Some("bob@example.com"));
    let blocked: (i64, Option<i64>) =
        sqlx::query_as("SELECT completed_surfaces,retry_at FROM frame_payloads WHERE frame_id=2")
            .fetch_one(&db.pool)
            .await
            .unwrap();
    assert_eq!(blocked.0, 0);
    assert!(blocked.1.is_some());
    assert_eq!(db.seal_frame_payloads().await.unwrap(), 1);
    db.set_frame_privacy_policy(&PrivacyPolicy::default())
        .await
        .unwrap();
    db.close().await;
}

struct UnavailableDetector;
#[async_trait::async_trait]
impl screenpipe_redact::Redactor for UnavailableDetector {
    fn name(&self) -> &str {
        "unavailable-test-detector"
    }
    fn version(&self) -> u32 {
        1
    }
    async fn redact_batch(
        &self,
        _: &[String],
    ) -> Result<Vec<screenpipe_redact::RedactionOutput>, screenpipe_redact::RedactError> {
        Err(screenpipe_redact::RedactError::Unavailable(
            "test outage".into(),
        ))
    }
}

#[tokio::test]
async fn detector_fallback_does_not_complete_archive_processing() {
    use screenpipe_redact::Redactor;
    let root = tempfile::tempdir().unwrap();
    let db = Arc::new(
        DatabaseManager::new_hybrid(root.path(), Default::default(), Default::default())
            .await
            .unwrap(),
    );
    db.execute_raw_sql_write("INSERT INTO frames(id,timestamp,full_text) VALUES(1,'2026-09-11','long input requiring the configured detector')").await.unwrap();
    let pipeline = Arc::new(Pipeline::regex_then_ai(
        Arc::new(UnavailableDetector),
        Default::default(),
    ));
    assert!(pipeline
        .redact("long input requiring the configured detector")
        .await
        .is_ok());
    let worker = Worker::new_with_writer(
        db.pool.clone(),
        db.coordinated_writer(),
        pipeline,
        WorkerConfig::default(),
    )
    .with_frame_storage(Arc::clone(&db));
    assert_eq!(worker.process_hybrid_frames(1).await.unwrap(), 0);
    assert_eq!(db.seal_frame_payloads().await.unwrap(), 0);
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT attempts FROM frame_payloads WHERE frame_id=1")
            .fetch_one(&db.pool)
            .await
            .unwrap(),
        1
    );
    db.close().await;
}

#[tokio::test]
async fn archived_elements_and_ui_are_redacted_while_audio_stays_unchanged() {
    let root = tempfile::tempdir().unwrap();
    let db = Arc::new(
        DatabaseManager::new_hybrid(root.path(), Default::default(), Default::default())
            .await
            .unwrap(),
    );
    db.execute_raw_sql_write("INSERT INTO frames(id,timestamp,full_text) VALUES(1,'2026-09-11T12:00:00Z','capture'); INSERT INTO elements(id,frame_id,source,role,text,properties) VALUES(1,1,'accessibility','AXTextField','alice@example.com','{\"value\":\"alice@example.com\"}'); INSERT INTO audio_chunks(id,file_path) VALUES(1,'test.wav'); INSERT INTO audio_transcriptions(id,audio_chunk_id,offset_index,timestamp,transcription) VALUES(1,1,0,'2026-09-11T12:00:00Z','alice@example.com'); INSERT INTO ui_events(id,timestamp,event_type,text_content,element_value,window_title) VALUES(1,'2026-09-11T12:00:00Z','text','alice@example.com','alice@example.com','alice@example.com');").await.unwrap();
    while db.seal_payloads().await.unwrap() != 0 {}
    let old_files: Vec<String> = sqlx::query_scalar(
        "SELECT path FROM _bulk_files WHERE table_name IN ('elements','ui_events')",
    )
    .fetch_all(&db.pool)
    .await
    .unwrap();
    let shutdown = Arc::new(tokio::sync::Notify::new());
    let worker = Worker::new_with_writer(
        db.pool.clone(),
        db.coordinated_writer(),
        Arc::new(Pipeline::regex_only_with_policy(
            TextRedactionPolicy::from_labels(&["email".into()]),
        )),
        WorkerConfig {
            resource_governor: None,
            poll_interval: std::time::Duration::from_millis(10),
            idle_between_batches: std::time::Duration::from_millis(1),
            max_cpu_cooldown: std::time::Duration::from_millis(10),
            ..Default::default()
        },
    )
    .with_frame_storage(Arc::clone(&db))
    .spawn_with_shutdown(Arc::clone(&shutdown));
    let mut completed = false;
    for _ in 0..200 {
        let count:i64=sqlx::query_scalar("SELECT (SELECT count(*) FROM elements WHERE redacted_at IS NOT NULL)+(SELECT count(*) FROM ui_events WHERE redacted_at IS NOT NULL)").fetch_one(&db.pool).await.unwrap();
        if count == 2 {
            completed = true;
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
    }
    shutdown.notify_one();
    worker.await.unwrap();
    assert!(completed);
    let output=db.query_raw_sql("SELECT e.text,e.properties,u.text_content,u.element_value,u.window_title FROM elements e CROSS JOIN ui_events u").await.unwrap();
    assert!(!output.to_string().contains("alice@example.com"));
    let audio = db
        .query_raw_sql("SELECT transcription,redacted_at FROM audio_transcriptions WHERE id=1")
        .await
        .unwrap();
    assert_eq!(audio[0]["transcription"], "alice@example.com");
    assert!(audio[0]["redacted_at"].is_null());
    while db.seal_payloads().await.unwrap() != 0 {}
    for _ in 0..16 {
        db.reclaim_frame_payloads().await.unwrap();
    }
    assert!(old_files.iter().all(|p| !root.path().join(p).exists()));
    db.verify_storage().await.unwrap();
    db.close().await;
}

#[tokio::test]
async fn hybrid_frame_propagates_ai_and_regex_spans_to_elements_in_single_model_pass() {
    use screenpipe_redact::{
        PipelineConfig, RedactError, RedactedSpan, RedactionOutput, SpanLabel,
    };
    use std::sync::atomic::{AtomicUsize, Ordering};

    struct CountingSpanAi {
        calls: AtomicUsize,
    }
    #[async_trait::async_trait]
    impl screenpipe_redact::Redactor for CountingSpanAi {
        fn name(&self) -> &str {
            "mock_onnx"
        }
        fn version(&self) -> u32 {
            9
        }
        async fn redact_batch(
            &self,
            texts: &[String],
        ) -> Result<Vec<RedactionOutput>, RedactError> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            Ok(texts
                .iter()
                .map(|text| {
                    let mut spans = Vec::new();
                    if let Some(pos) = text.find("HunterSecretToken99") {
                        spans.push(RedactedSpan {
                            start: pos,
                            end: pos + "HunterSecretToken99".len(),
                            label: SpanLabel::Secret,
                            subtype: None,
                            text: "HunterSecretToken99".into(),
                        });
                    }
                    RedactionOutput {
                        input: text.clone(),
                        redacted: text.replace("HunterSecretToken99", "[SECRET]"),
                        spans,
                    }
                })
                .collect())
        }
    }

    let root = tempfile::tempdir().unwrap();
    let db = Arc::new(
        DatabaseManager::new_hybrid(root.path(), Default::default(), Default::default())
            .await
            .unwrap(),
    );
    db.execute_raw_sql_write(
        "INSERT INTO frames(id,timestamp,full_text,accessibility_text,accessibility_tree_json,text_json,window_name) \
         VALUES(1,'2026-12-03T18:00:00Z', \
           'Email alice@example.com token HunterSecretToken99', \
           'Email alice@example.com token HunterSecretToken99', \
           '{\"text\":\"HunterSecretToken99\",\"value\":\"alice@example.com\"}', \
           '[{\"text\":\"HunterSecretToken99\",\"left\":\"0.1\"}]', \
           'Doc HunterSecretToken99'); \
         INSERT INTO elements(id,frame_id,source,role,text,properties) VALUES \
           (1,1,'accessibility','AXStaticText','Token HunterSecretToken99',NULL), \
           (2,1,'accessibility','AXTextField',NULL,'{\"value\":\"alice@example.com\"}'), \
           (3,1,'accessibility','AXButton','Cancel',NULL);",
    )
    .await
    .unwrap();
    db.seal_frame_payloads().await.unwrap();

    let ai = Arc::new(CountingSpanAi {
        calls: AtomicUsize::new(0),
    });
    let pipeline = Arc::new(Pipeline::regex_then_ai(
        ai.clone(),
        PipelineConfig {
            policy: TextRedactionPolicy::from_labels(&["secret".into(), "email".into()]),
            ai_min_chars: 1,
            ..Default::default()
        },
    ));
    let worker = Worker::new_with_writer(
        db.pool.clone(),
        db.coordinated_writer(),
        pipeline,
        WorkerConfig::default(),
    )
    .with_frame_storage(Arc::clone(&db));

    assert_eq!(worker.process_hybrid_frames(1).await.unwrap(), 1);
    assert_eq!(
        ai.calls.load(Ordering::SeqCst),
        1,
        "all frame surfaces + elements must reconcile from ONE model call"
    );

    let payloads = db.frame_payloads(&[1], Projection::All).await.unwrap();
    let serialized = serde_json::to_string(&payloads[&1]).unwrap();
    assert!(!serialized.contains("alice@example.com"), "{serialized}");
    assert!(!serialized.contains("HunterSecretToken99"), "{serialized}");

    let unredacted_elements: i64 =
        sqlx::query_scalar("SELECT count(*) FROM elements WHERE redacted_at IS NULL")
            .fetch_one(&db.pool)
            .await
            .unwrap();
    assert_eq!(unredacted_elements, 0);

    let el_dump = db
        .query_raw_sql("SELECT id, text, properties FROM elements ORDER BY id")
        .await
        .unwrap()
        .to_string();
    assert!(!el_dump.contains("alice@example.com"), "{el_dump}");
    assert!(!el_dump.contains("HunterSecretToken99"), "{el_dump}");
    db.close().await;
}

#[tokio::test]
async fn unreadable_head_does_not_block_history_and_retries_without_loss() {
    let root = tempfile::tempdir().unwrap();
    let db = Arc::new(
        DatabaseManager::new_hybrid(root.path(), Default::default(), Default::default())
            .await
            .unwrap(),
    );
    let worker = Worker::new_with_writer(
        db.pool.clone(),
        db.coordinated_writer(),
        Arc::new(Pipeline::regex_only_with_policy(
            TextRedactionPolicy::from_labels(&["email".into()]),
        )),
        WorkerConfig::default(),
    )
    .with_frame_storage(Arc::clone(&db));
    db.execute_raw_sql_write("INSERT INTO frames(id,timestamp,full_text) VALUES(1,'2026-09-11','keep this'),(2,'2026-09-12','second'),(3,'2026-09-13','third')").await.unwrap();
    // Force the real response-budget guard without allocating a huge fixture.
    let bytes: i64 = sqlx::query_scalar("SELECT bytes FROM frame_payloads WHERE frame_id=1")
        .fetch_one(&db.pool)
        .await
        .unwrap();
    db.execute_raw_sql_write("UPDATE frame_payloads SET bytes=600000000 WHERE frame_id=1")
        .await
        .unwrap();
    assert_eq!(worker.process_hybrid_frames(3).await.unwrap(), 2);
    let pending:(i64,i64,i64,String) = sqlx::query_as("SELECT completed_surfaces,attempts,retry_at,full_text FROM frame_payloads JOIN frames ON id=frame_id WHERE frame_id=1").fetch_one(&db.pool).await.unwrap();
    assert_eq!((pending.0, pending.1), (0, 1));
    assert!(pending.2 > 0);
    assert_eq!(pending.3, "keep this");
    assert_eq!(db.seal_frame_payloads().await.unwrap(), 2);
    assert_eq!(worker.process_hybrid_frames(3).await.unwrap(), 0);
    // Simulate a readable source and expired backoff. No requeue or restart.
    db.execute_raw_sql_write(&format!(
        "UPDATE frame_payloads SET bytes={bytes},retry_at=1 WHERE frame_id=1"
    ))
    .await
    .unwrap();
    assert_eq!(worker.process_hybrid_frames(3).await.unwrap(), 1);
    assert_eq!(db.seal_frame_payloads().await.unwrap(), 1);
    let frames = db
        .frame_payloads(&[1, 2, 3], Projection::All)
        .await
        .unwrap();
    for (id, text) in [(1, "keep this"), (2, "second"), (3, "third")] {
        assert_eq!(frames[&id].full_text.as_deref(), Some(text));
    }
    db.close().await;
}

#[tokio::test]
async fn malformed_text_does_not_starve_old_frames_during_capture() {
    let root = tempfile::tempdir().unwrap();
    let db = Arc::new(
        DatabaseManager::new_hybrid(root.path(), Default::default(), Default::default())
            .await
            .unwrap(),
    );
    let worker = Worker::new_with_writer(
        db.pool.clone(),
        db.coordinated_writer(),
        Arc::new(Pipeline::regex_only_with_policy(
            TextRedactionPolicy::from_labels(&["email".into()]),
        )),
        WorkerConfig::default(),
    )
    .with_frame_storage(Arc::clone(&db));

    db.execute_raw_sql_write(
        "WITH RECURSIVE f(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM f WHERE i<21)
        INSERT INTO frames(id,timestamp,full_text) SELECT i,'2026-09-11','original' FROM f;
        UPDATE frames SET full_text=CAST(X'FF' AS TEXT) WHERE id=1;
        UPDATE frames SET window_name=CAST(X'FF' AS TEXT) WHERE id=2;
        UPDATE frames SET browser_url=CAST(X'FF' AS TEXT) WHERE id=3;
        UPDATE frames SET accessibility_text=CAST(X'FF' AS TEXT) WHERE id=4;
        UPDATE frames SET text_json=CAST(X'FF' AS TEXT) WHERE id=5;
        UPDATE frames SET accessibility_tree_json=CAST(X'FF' AS TEXT) WHERE id=6;",
    )
    .await
    .unwrap();
    for _ in 0..14 {
        db.execute_raw_sql_write("INSERT INTO frames(timestamp,full_text) VALUES('2026-09-12','new'),('2026-09-12','new'),('2026-09-12','new'),('2026-09-12','new')").await.unwrap();
        worker.process_hybrid_frames(4).await.unwrap();
    }
    let deferred:i64=sqlx::query_scalar("SELECT count(*) FROM frame_payloads WHERE frame_id<=6 AND attempts=1 AND retry_at IS NOT NULL AND completed_surfaces=0 AND state='staged'").fetch_one(&db.pool).await.unwrap();
    assert_eq!(deferred, 6);
    let ready:i64=sqlx::query_scalar("SELECT count(*) FROM frame_payloads CROSS JOIN storage_metadata WHERE frame_id BETWEEN 7 AND 21 AND (completed_surfaces & required_surfaces)=required_surfaces").fetch_one(&db.pool).await.unwrap();
    assert_eq!(ready, 15);
    db.close().await;
}
