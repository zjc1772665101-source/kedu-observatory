CREATE TABLE IF NOT EXISTS coordinator_chat (
 id TEXT PRIMARY KEY, thread TEXT NOT NULL, attempt INTEGER NOT NULL, title TEXT NOT NULL,
 client_key TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL,
 lease TEXT, lease_until TEXT, luo TEXT, luo_at TEXT, child TEXT, child_at TEXT,
 UNIQUE(thread,attempt,client_key)
);
CREATE INDEX IF NOT EXISTS coordinator_chat_queue ON coordinator_chat(luo_at,lease_until,created_at);
