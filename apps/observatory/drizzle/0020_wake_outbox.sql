CREATE TABLE IF NOT EXISTS wake_outbox (
 event_id TEXT PRIMARY KEY,
 msg_id TEXT NOT NULL UNIQUE,
 scope_kind TEXT NOT NULL CHECK(scope_kind IN ('home','task')),
 attempt INTEGER NOT NULL CHECK(attempt >= 0 AND attempt <= 99999),
 msg_created_at TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','delivered','inactive','failed')),
 attempts INTEGER NOT NULL DEFAULT 0,
 last_phase TEXT,
 last_attempt_at TEXT,
 next_retry_at TEXT,
 delivered_at TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS wake_outbox_pending ON wake_outbox(status, next_retry_at, created_at);
