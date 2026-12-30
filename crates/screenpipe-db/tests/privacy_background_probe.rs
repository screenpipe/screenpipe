// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
use screenpipe_db::{
    storage::{PrivacyPolicy, Projection},
    DatabaseManager,
};
use std::time::Duration;

#[tokio::test]
async fn background_revisits_checked_history() {
    let root = tempfile::tempdir().unwrap();
    let db = DatabaseManager::new_hybrid(root.path(), Default::default(), Default::default())
        .await
        .unwrap();
    db.set_frame_privacy_policy(&PrivacyPolicy {
        identity: "probe".into(),
        required_surfaces: 1,
    })
    .await
    .unwrap();
    db.execute_raw_sql_write("WITH RECURSIVE f(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM f WHERE i<16385) INSERT INTO frames(id,timestamp,full_text) SELECT i,'2026-09-11',printf('sample %d',i) FROM f").await.unwrap();
    for id in [16385, 1] {
        let rows = db.frame_payloads(&[id], Projection::All).await.unwrap();
        assert!(db
            .replace_frame_payload(&rows[&id], "probe", 1, None, None)
            .await
            .unwrap());
        tokio::time::timeout(Duration::from_secs(45), async {
            loop {
                let state: String =
                    sqlx::query_scalar("SELECT state FROM frame_payloads WHERE frame_id=?")
                        .bind(id)
                        .fetch_one(&db.pool)
                        .await
                        .unwrap();
                if state == "sealed" {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(200)).await;
            }
        })
        .await
        .unwrap();
    }
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM frame_payloads WHERE state='staged'")
        .fetch_one(&db.pool)
        .await
        .unwrap();
    assert_eq!(n, 16383);
    db.close().await;
    let db = DatabaseManager::new(
        root.path().join("db.sqlite").to_str().unwrap(),
        Default::default(),
    )
    .await
    .unwrap();
    let rows = db
        .frame_payloads(&[1, 2, 16385], Projection::All)
        .await
        .unwrap();
    for id in [1, 2, 16385] {
        assert_eq!(
            rows[&id].full_text.as_ref().unwrap(),
            &format!("sample {id}")
        );
    }
    db.close().await;
}

#[tokio::test]
async fn automatic_archive_after_invalid_page() {
    let root = tempfile::tempdir().unwrap();
    let db = DatabaseManager::new_hybrid(root.path(), Default::default(), Default::default())
        .await
        .unwrap();
    db.execute_raw_sql_write("WITH RECURSIVE f(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM f WHERE i<1040)
 INSERT INTO frames(id,timestamp,full_text) SELECT i,'2026-09-11',case when i<=1024 then CAST(X'FF' AS TEXT) else 'valid' end FROM f").await.unwrap();
    db.set_frame_privacy_policy(&Default::default())
        .await
        .unwrap();
    tokio::time::timeout(Duration::from_secs(40), async {
        loop {
            let n: i64 =
                sqlx::query_scalar("SELECT count(*) FROM frame_payloads WHERE state='sealed'")
                    .fetch_one(&db.pool)
                    .await
                    .unwrap();
            if n == 16 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
    })
    .await
    .unwrap();
    let bad:i64=sqlx::query_scalar("SELECT count(*) FROM frame_payloads JOIN frames ON id=frame_id WHERE state='staged' AND hex(full_text)='FF'").fetch_one(&db.pool).await.unwrap();
    assert_eq!(bad, 1024);
    assert!(db.seal_frame_payloads().await.is_err());
    db.close().await;
}
