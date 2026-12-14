-- Optional private service clock for native V2 schedules. No grants, credentials or demo records.
CREATE TABLE IF NOT EXISTS native_clock (
 slot INTEGER PRIMARY KEY CHECK(slot=1),
 owner_digest TEXT NOT NULL,
 accepted_second INTEGER NOT NULL,
 last_tick_at TEXT
);
--> statement-breakpoint
-- A check observes the existing source checkpoint, never modifies or confirms it.
CREATE TABLE IF NOT EXISTS native_clock_checks (
 policy_id TEXT NOT NULL,
 slot INTEGER NOT NULL CHECK(slot>=1),
 task_id TEXT NOT NULL,
 version TEXT NOT NULL,
 scheduled_at TEXT NOT NULL,
 checked_at TEXT NOT NULL,
 request_id TEXT,
 doc TEXT NOT NULL,
 PRIMARY KEY(policy_id,slot)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS native_checked ON native_clock_checks(task_id,checked_at);
