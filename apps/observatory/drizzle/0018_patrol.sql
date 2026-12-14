CREATE TABLE IF NOT EXISTS task_patrol (
 stream TEXT NOT NULL, task TEXT NOT NULL, attempt INTEGER NOT NULL,
 period INTEGER NOT NULL CHECK(period BETWEEN 60 AND 600),
 paused INTEGER NOT NULL DEFAULT 0, edit INTEGER NOT NULL DEFAULT 1,
 phase TEXT NOT NULL, due INTEGER, checked INTEGER, checked_rev INTEGER, checks INTEGER NOT NULL DEFAULT 0,
 kind TEXT, reported INTEGER, progress INTEGER,
 PRIMARY KEY(stream,task,attempt)
);
CREATE INDEX IF NOT EXISTS task_patrol_due ON task_patrol(due) WHERE due IS NOT NULL;
