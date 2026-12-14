-- Append only; the historical v1 message and policy tables remain independent.
CREATE TABLE IF NOT EXISTS native_requests (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  client_key TEXT UNIQUE NOT NULL,
  route_tag TEXT NOT NULL,
  policy_id TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  ready_at TEXT,
  phase INTEGER NOT NULL,
  version TEXT NOT NULL,
  doc TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS native_tail ON native_requests(created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS native_ready ON native_requests(route_tag,phase,ready_at,created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS native_scheduled ON native_requests(task_id,policy_id,phase);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS native_policies (
  task_id TEXT PRIMARY KEY,
  id TEXT UNIQUE NOT NULL,
  version TEXT NOT NULL,
  doc TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS native_presence (
  task_id TEXT PRIMARY KEY,
  route_tag TEXT NOT NULL,
  polled_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS native_audit (
  version TEXT PRIMARY KEY,
  target TEXT NOT NULL,
  at TEXT NOT NULL,
  source TEXT NOT NULL,
  status TEXT NOT NULL,
  scope_hash TEXT NOT NULL,
  event_id TEXT,
  evidence_hash TEXT,
  schedule_key TEXT UNIQUE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS native_audit_history ON native_audit(target,at);

--> statement-breakpoint
-- A route is a candidate until the sole owner activates it. Never delete tombstones.
CREATE TABLE IF NOT EXISTS native_route_authority (
  task_id TEXT PRIMARY KEY,
  task_attempt INTEGER NOT NULL,
  actor TEXT NOT NULL,
  epoch INTEGER NOT NULL CHECK(epoch > 0),
  route_hash TEXT NOT NULL,
  owner_digest TEXT NOT NULL,
  active INTEGER NOT NULL CHECK(active IN (0,1)),
  version TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS native_route_audit (
  version TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  task_attempt INTEGER NOT NULL,
  actor TEXT NOT NULL,
  epoch INTEGER NOT NULL,
  route_hash TEXT NOT NULL,
  prior_epoch INTEGER,
  prior_actor TEXT,
  at TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source='owner'),
  status TEXT NOT NULL CHECK(status IN ('activated','rotated','revoked'))
);
