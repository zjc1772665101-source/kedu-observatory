-- Append-only authenticated callback binding after a verified warm check.
-- No visitor id, message content, event payload, bearer, key or signed document.
CREATE TABLE native_callback_mark (
 binding TEXT PRIMARY KEY NOT NULL REFERENCES native_stop_ledger(binding),
 marker TEXT NOT NULL UNIQUE CHECK(length(marker)=64),
 identity_hash TEXT NOT NULL CHECK(length(identity_hash)=64),
 sub_digest TEXT NOT NULL CHECK(length(sub_digest)=64),
 rev INTEGER NOT NULL CHECK(rev>0),
 proof_hash TEXT NOT NULL CHECK(length(proof_hash)=64),
 confirmed INTEGER NOT NULL CHECK(confirmed>0)
);
