CREATE TABLE IF NOT EXISTS task_messages (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  client_key TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('owner_to_agent', 'agent_to_owner', 'auto_checkin')),
  kind TEXT NOT NULL CHECK (kind IN ('ask', 'directive', 'ping', 'reply', 'system')),
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'delivered', 'replied', 'expired', 'cancelled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  delivered_at TEXT,
  reply_to TEXT,
  UNIQUE(task_id, client_key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_task_messages_task_time ON task_messages(task_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_task_messages_status ON task_messages(status, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS checkin_policies (
  task_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  interval_min INTEGER NOT NULL DEFAULT 30 CHECK (interval_min IN (5, 15, 30, 60, 120)),
  prompt_template TEXT NOT NULL,
  only_when_stale INTEGER NOT NULL DEFAULT 1 CHECK (only_when_stale IN (0, 1)),
  stop_on_terminal INTEGER NOT NULL DEFAULT 1 CHECK (stop_on_terminal IN (0, 1)),
  max_pings INTEGER NOT NULL DEFAULT 6 CHECK (max_pings >= 1 AND max_pings <= 24),
  sent_count INTEGER NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  last_sent_at TEXT,
  next_due_at TEXT,
  updated_at TEXT NOT NULL
);
