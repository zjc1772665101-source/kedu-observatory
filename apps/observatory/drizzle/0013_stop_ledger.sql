-- Additive. One row per explicitly linked shift. No tokens, callback URLs, execution traces, chat IDs or mutable task data.
CREATE TABLE native_stop_ledger (
  binding TEXT PRIMARY KEY NOT NULL REFERENCES native_shift_binding(binding),
  tag TEXT NOT NULL UNIQUE CHECK(length(tag)=64),
  scope TEXT NOT NULL UNIQUE CHECK(length(scope)=32),
  epoch INTEGER NOT NULL CHECK(epoch>0),
  owner_digest TEXT NOT NULL,
  sub_digest TEXT NOT NULL CHECK(length(sub_digest)=64),
  engine_key TEXT NOT NULL UNIQUE CHECK(length(engine_key)=64),
  relay_key TEXT NOT NULL UNIQUE CHECK(length(relay_key)=64),
  identity_hash TEXT NOT NULL CHECK(length(identity_hash)=64),
  active_hash TEXT NOT NULL CHECK(length(active_hash)=64),
  issued INTEGER NOT NULL, expiry INTEGER NOT NULL, linked_at INTEGER NOT NULL,
  native_at INTEGER,native_hash TEXT,
  engine_at INTEGER,engine_hash TEXT,
  relay_at INTEGER,relay_hash TEXT,
  sealed_at INTEGER,
  CHECK(issued<=linked_at AND linked_at<expiry AND engine_key<>relay_key),
  CHECK((native_at IS NULL)=(native_hash IS NULL)),
  CHECK((engine_at IS NULL)=(engine_hash IS NULL)),
  CHECK((relay_at IS NULL)=(relay_hash IS NULL)),
  CHECK(sealed_at IS NULL OR (native_at NOT NULL AND engine_at NOT NULL AND relay_at NOT NULL))
);
