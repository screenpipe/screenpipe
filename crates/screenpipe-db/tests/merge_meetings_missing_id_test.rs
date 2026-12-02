// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

//! Regression tests for `DatabaseManager::merge_meetings` when a requested id
//! no longer exists.
//!
//! Bug: the survivor was picked as `min(ids)` before reading the rows. If that
//! lowest id was stale (deleted concurrently, or a stale UI selection), the
//! survivor UPDATE hit zero rows while every existing meeting in the set was
//! deleted as a "loser" and committed. The final read-back then failed with
//! `RowNotFound`, leaving every real meeting permanently gone.
//!
//! Fix: survivor and losers come from the rows that actually exist.

#[cfg(test)]
mod tests {
    use screenpipe_db::DatabaseManager;

    async fn setup_test_db() -> DatabaseManager {
        let db = DatabaseManager::new("sqlite::memory:", Default::default())
            .await
            .unwrap();
        sqlx::migrate!("./src/migrations")
            .run(&db.pool)
            .await
            .unwrap();
        db
    }

    /// Insert a meeting and end it right away. `idx_meetings_single_open`
    /// allows only one open meeting, and merges act on finished meetings.
    async fn insert_ended(
        db: &DatabaseManager,
        title: Option<&str>,
        attendees: Option<&str>,
    ) -> i64 {
        let id = db
            .insert_meeting("zoom", "auto", title, attendees)
            .await
            .unwrap();
        let now = chrono::Utc::now()
            .format("%Y-%m-%dT%H:%M:%S%.3fZ")
            .to_string();
        db.end_meeting(id, &now, None).await.unwrap();
        id
    }

    async fn meeting_exists(db: &DatabaseManager, id: i64) -> bool {
        let row: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM meetings WHERE id = ?1")
            .bind(id)
            .fetch_one(&db.pool)
            .await
            .unwrap();
        row.0 == 1
    }

    async fn delete_meeting_row(db: &DatabaseManager, id: i64) {
        sqlx::query("DELETE FROM meetings WHERE id = ?1")
            .bind(id)
            .execute(&db.pool)
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn merge_with_missing_lowest_id_keeps_existing_meetings() {
        let db = setup_test_db().await;
        let stale = insert_ended(&db, None, None).await;
        let a = insert_ended(&db, Some("Planning"), Some("Ana")).await;
        let b = insert_ended(&db, None, Some("Bo")).await;
        assert!(stale < a && a < b);

        // The lowest id disappears before the merge runs.
        delete_meeting_row(&db, stale).await;

        let merged = db
            .merge_meetings(&[stale, a, b])
            .await
            .expect("merge must succeed using the meetings that still exist");

        assert_eq!(merged.id, a, "survivor is the lowest existing id");
        assert_eq!(merged.title.as_deref(), Some("Planning"));
        assert_eq!(merged.attendees.as_deref(), Some("Ana, Bo"));
        assert!(meeting_exists(&db, a).await, "survivor must not be deleted");
        assert!(!meeting_exists(&db, b).await, "loser is merged away");
    }

    #[tokio::test]
    async fn merge_with_only_one_existing_id_deletes_nothing() {
        let db = setup_test_db().await;
        let stale = insert_ended(&db, None, None).await;
        let a = insert_ended(&db, Some("Solo"), None).await;
        delete_meeting_row(&db, stale).await;

        let merged = db.merge_meetings(&[stale, a]).await.unwrap();

        assert_eq!(merged.id, a);
        assert_eq!(merged.title.as_deref(), Some("Solo"));
        assert!(meeting_exists(&db, a).await);
    }

    #[tokio::test]
    async fn merge_with_no_existing_ids_is_row_not_found() {
        let db = setup_test_db().await;
        let err = db.merge_meetings(&[9_998, 9_999]).await.unwrap_err();
        assert!(matches!(err, sqlx::Error::RowNotFound), "got {err:?}");
    }

    #[tokio::test]
    async fn merge_with_all_ids_present_is_unchanged() {
        let db = setup_test_db().await;
        let a = insert_ended(&db, None, None).await;
        let b = insert_ended(&db, Some("Later title"), None).await;

        // Order of `ids` must not matter.
        let merged = db.merge_meetings(&[b, a]).await.unwrap();

        assert_eq!(merged.id, a);
        assert_eq!(merged.title.as_deref(), Some("Later title"));
        assert!(meeting_exists(&db, a).await);
        assert!(!meeting_exists(&db, b).await);
    }
}
