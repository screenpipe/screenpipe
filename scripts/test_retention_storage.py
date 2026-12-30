# screenpipe — AI that knows everything you've seen, said, or heard
# https://screenpipe.com
"""Run with python3 scripts/test_retention_storage.py. No user database needed."""

import re
import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class RetentionStorage(unittest.TestCase):
    def test_staging_report(self):
        db = sqlite3.connect(":memory:")
        db.executescript("""
            CREATE TABLE frame_payloads(frame_id INTEGER PRIMARY KEY, state, completed_surfaces, bytes, policy, retry_at);
            CREATE TABLE storage_metadata(required_surfaces, policy, record_limit);
            CREATE TABLE _privacy_work(kind, id TEXT, available_at);
            CREATE TABLE _privacy_release(kind, id TEXT);
            INSERT INTO storage_metadata VALUES(63, 'current', 100);
            WITH RECURSIVE ids(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM ids WHERE i<513)
            INSERT INTO frame_payloads SELECT i,'staged',(i-1)%64,1,'current',NULL FROM ids;
            INSERT INTO _privacy_work VALUES('frames','1',0),('frames','2',unixepoch()+3600);
            INSERT INTO _privacy_release VALUES('frames','1'),('frames','2');
            UPDATE frame_payloads SET bytes=101 WHERE frame_id=64;
            UPDATE frame_payloads SET policy='previous' WHERE frame_id=128;
            UPDATE frame_payloads SET retry_at=unixepoch()+3600 WHERE frame_id=1;
            PRAGMA query_only=ON;
        """)
        sql = (ROOT / "scripts/retention-staging-report.sql").read_text()
        self.assertEqual(db.execute(sql).fetchall(), [(512, *([256] * 6), 1, 1, 1, 1, 1, 510, 6)])

    def test_writer_work_is_bounded_by_candidates(self):
        # Exercise the actual file selection and eviction statements. Use SQLite
        # VM steps instead of a wall-clock threshold on shared CI machines.
        source = (ROOT / "crates/screenpipe-db/src/db/maintenance.rs").read_text()
        body = source.split("pub async fn evict_media_in_range", 1)[1].split("tx.commit()", 1)[0]
        for kind, table in [("video", "frames"), ("audio", "audio_transcriptions")]:
            db = sqlite3.connect(":memory:")
            db.executescript(f"""
                CREATE TABLE {table}(timestamp INTEGER, {kind}_chunk_id INTEGER);
                CREATE TABLE {kind}_chunks(id INTEGER PRIMARY KEY, file_path TEXT, evicted_at TEXT);
                WITH RECURSIVE ids(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM ids WHERE i<100000)
                INSERT INTO {table} SELECT i,i/10 FROM ids;
                INSERT INTO {kind}_chunks SELECT DISTINCT {kind}_chunk_id,'/'||{kind}_chunk_id,NULL FROM {table};
                INSERT INTO {table} VALUES(0,NULL);
                CREATE INDEX by_time ON {table}(timestamp);
                CREATE INDEX by_chunk ON {table}({kind}_chunk_id);
                ANALYZE;
            """)
            select, update = [q for q in re.findall(r'r#"(.*?)"#', body, re.S) if kind + "_chunks" in q]
            db.set_progress_handler(lambda: 1, 100000)
            # Both boundary chunks straddle the window. Ignore unrelated NULLs.
            self.assertEqual(db.execute(select, (502, 521)).fetchall(), [("/51",)])
            self.assertEqual(db.execute(update, (502, 521)).rowcount, 1)
            self.assertEqual(db.execute(select, (502, 521)).fetchall(), [])


if __name__ == "__main__":
    unittest.main()
