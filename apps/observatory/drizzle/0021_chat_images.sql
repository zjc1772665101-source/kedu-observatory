-- Added independently, so existing conversations and wake subscriptions stay intact.
-- A digest binds the owner receipt to exactly the normalized pixels sent.
CREATE TABLE IF NOT EXISTS chat_images (
 message_id TEXT PRIMARY KEY REFERENCES coordinator_chat(id) ON DELETE CASCADE,
 sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 width INTEGER NOT NULL CHECK(width BETWEEN 1 AND 2048),
 height INTEGER NOT NULL CHECK(height BETWEEN 1 AND 2048),
 data TEXT NOT NULL CHECK(length(data) BETWEEN 4 AND 611672)
);
