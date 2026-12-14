-- Append-only. Never treat a historical 'delivered' or pre-binding queue item as an ACK.
CREATE TABLE IF NOT EXISTS collab_dispatch (
  message_id TEXT PRIMARY KEY,
  task_attempt INTEGER NOT NULL,
  actor TEXT,
  claim_attempt INTEGER NOT NULL DEFAULT 0,
  lease_id TEXT,
  lease_until TEXT,
  claimed_at TEXT,
  ack_attempt INTEGER,
  ack_at TEXT
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS collab_routes (
  task_id TEXT PRIMARY KEY,
  task_attempt INTEGER NOT NULL,
  actor TEXT NOT NULL,
  last_poll_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS collab_policy_bindings (
  task_id TEXT PRIMARY KEY,
  task_attempt INTEGER NOT NULL,
  generation TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_task_messages_tail ON task_messages(created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_task_messages_key ON task_messages(client_key);
