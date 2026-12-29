-- screenpipe — AI that knows everything you've seen, said, or heard
-- https://screenpipe.com
-- sqlite3 -readonly -header /path/to/db.sqlite < scripts/retention-staging-report.sql
-- Hybrid storage only. Sample the first 512 staged IDs without reading content.
-- Counts overlap. A missing bit means incomplete, not necessarily a failure.
-- Storage backoff and the newer release queue have separate retry schedules.
WITH sample AS MATERIALIZED (
    SELECT frame_id, completed_surfaces, bytes, policy, retry_at
    FROM frame_payloads WHERE state = 'staged' ORDER BY frame_id LIMIT 512
), checks AS (
    SELECT m.required_surfaces & ~s.completed_surfaces AS missing,
           s.policy <> m.policy AS policy_changed,
           s.bytes > m.record_limit AS oversized,
           s.retry_at > unixepoch() AS storage_deferred,
           w.available_at > unixepoch() AS release_deferred,
           w.available_at <= unixepoch() AS release_due,
           r.id IS NULL AS no_receipt_row
    FROM sample s CROSS JOIN storage_metadata m
    LEFT JOIN _privacy_work w ON w.kind = 'frames' AND w.id = CAST(s.frame_id AS TEXT)
    LEFT JOIN _privacy_release r ON r.kind = 'frames' AND r.id = CAST(s.frame_id AS TEXT)
)
SELECT count(*) AS sampled,
       count(*) FILTER (WHERE missing & 1) AS full_text_pending,
       count(*) FILTER (WHERE missing & 2) AS accessibility_text_pending,
       count(*) FILTER (WHERE missing & 4) AS accessibility_tree_pending,
       count(*) FILTER (WHERE missing & 8) AS text_json_pending,
       count(*) FILTER (WHERE missing & 16) AS window_name_pending,
       count(*) FILTER (WHERE missing & 32) AS browser_url_pending,
       count(*) FILTER (WHERE policy_changed) AS policy_mismatch,
       count(*) FILTER (WHERE oversized) AS oversized,
       count(*) FILTER (WHERE storage_deferred) AS storage_deferred,
       count(*) FILTER (WHERE release_deferred) AS release_deferred,
       count(*) FILTER (WHERE release_due) AS release_due,
       count(*) FILTER (WHERE no_receipt_row) AS no_receipt_row,
       count(*) FILTER (WHERE missing = 0 AND NOT policy_changed AND NOT oversized) AS sealable
FROM checks;
