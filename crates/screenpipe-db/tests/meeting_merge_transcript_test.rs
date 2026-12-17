// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

use chrono::{DateTime, Duration, Utc};
use screenpipe_db::DatabaseManager;

async fn recorded_call(
    db: &DatabaseManager,
    start: DateTime<Utc>,
    item: &str,
    text: &str,
) -> (i64, i64) {
    let meeting = db
        .insert_meeting_with_calendar_at("zoom", "manual", None, None, None, start)
        .await
        .unwrap();
    let segment = db
        .insert_meeting_transcript_segment_with_identity(
            meeting,
            "deepgram",
            Some("nova-3"),
            item,
            "System Audio",
            "output",
            &format!("stream-{meeting}"),
            Some(&format!("voice-{meeting}")),
            Some("speaker 1"),
            text,
            start + Duration::seconds(5),
        )
        .await
        .unwrap();
    db.end_meeting(meeting, &(start + Duration::minutes(1)).to_rfc3339(), None)
        .await
        .unwrap();
    (meeting, segment)
}

#[tokio::test]
async fn merge_preserves_live_turns_when_provider_item_ids_restart() {
    let db = DatabaseManager::new("sqlite::memory:", Default::default())
        .await
        .unwrap();
    let start = Utc::now() - Duration::minutes(10);
    let (a, first) = recorded_call(&db, start, "0", "the proposal").await;
    let (b, second) = recorded_call(&db, start + Duration::minutes(2), "0", "the objection").await;
    let (c, third) = recorded_call(&db, start + Duration::minutes(4), "0", "the decision").await;
    // The same provider id on a different capture device is not a collision.
    let fourth = db
        .insert_meeting_transcript_segment(
            c,
            "deepgram",
            Some("nova-3"),
            "0",
            "Mic",
            "input",
            None,
            "confirmed",
            start + Duration::minutes(4) + Duration::seconds(10),
        )
        .await
        .unwrap();
    let (other, _) = recorded_call(&db, start + Duration::minutes(6), "0", "unrelated").await;

    let merged = db.merge_meetings(&[c, b, a]).await.unwrap();
    let turns = db
        .list_meeting_transcript_segments(merged.id)
        .await
        .unwrap();
    assert_eq!(
        turns
            .iter()
            .map(|s| (s.id, s.transcript.as_str()))
            .collect::<Vec<_>>(),
        [
            (first, "the proposal"),
            (second, "the objection"),
            (third, "the decision"),
            (fourth, "confirmed")
        ]
    );
    assert!(turns.iter().all(|s| s.meeting_id == a));
    assert_eq!(turns[0].item_id, "0");
    assert_ne!(turns[1].item_id, turns[0].item_id);
    assert_eq!(turns[1].session_speaker_id, Some(format!("voice-{b}")));
    assert_ne!(turns[2].item_id, turns[1].item_id);
    assert_eq!(turns[3].item_id, "0");
    assert_eq!(
        db.count_meeting_transcript_segments(other).await.unwrap(),
        1
    );
    // Retrying the original request after the source rows are gone is harmless.
    db.merge_meetings(&[a, b, c]).await.unwrap();
    assert_eq!(db.count_meeting_transcript_segments(a).await.unwrap(), 4);
}

#[tokio::test]
async fn failed_merge_leaves_each_transcript_with_its_original_meeting() {
    let db = DatabaseManager::new("sqlite::memory:", Default::default())
        .await
        .unwrap();
    let start = Utc::now() - Duration::minutes(5);
    let (a, first) = recorded_call(&db, start, "0", "before").await;
    let (b, second) = recorded_call(&db, start + Duration::minutes(2), "0", "after").await;
    db.execute_raw_sql_write(
        "CREATE TRIGGER reject_merge BEFORE DELETE ON meetings
         BEGIN SELECT RAISE(ABORT, 'cannot remove source meeting'); END;",
    )
    .await
    .unwrap();

    let error = db.merge_meetings(&[a, b]).await.unwrap_err();
    assert!(error.to_string().contains("cannot remove source meeting"));
    // Dropping the injected fault through the writer waits for the failed
    // transaction's asynchronous rollback before the read pool checks it.
    db.execute_raw_sql_write("DROP TRIGGER reject_merge")
        .await
        .unwrap();
    for (meeting, segment) in [(a, first), (b, second)] {
        let turns = db.list_meeting_transcript_segments(meeting).await.unwrap();
        assert_eq!(turns.len(), 1);
        assert_eq!(turns[0].id, segment);
        assert_eq!(turns[0].item_id, "0");
    }
}
