-- Offline proposal only. Requires the combined 0000..0005 manifest; no deployed files are renumbered.
-- UTC integer seconds. All watches optional at product level; this lane is private and disabled by default.
CREATE TABLE native_reports (
 grant_version TEXT NOT NULL REFERENCES native_route_audit(version),
 seq INTEGER NOT NULL CHECK(seq BETWEEN 1 AND 1000000),
 event_digest TEXT NOT NULL CHECK(length(event_digest)=64),
 kind TEXT NOT NULL CHECK(kind IN('accepted','progress','blocked','confirmed_unchanged','result')),
 fact_hash TEXT NOT NULL CHECK(length(fact_hash)=64),
 source_at INTEGER NOT NULL, committed_at INTEGER NOT NULL,
 PRIMARY KEY(grant_version,seq),
 UNIQUE(grant_version,event_digest)
);
--> statement-breakpoint
-- The only outbox. No task, text, evidence or message duplication. A null due with rev>0 is a cancel.
CREATE TABLE room_clock (
 scope TEXT PRIMARY KEY NOT NULL CHECK(length(scope) BETWEEN 32 AND 64 AND scope NOT GLOB '*[^0-9a-f]*'),
 owner_digest TEXT NOT NULL,
 epoch INTEGER NOT NULL CHECK(epoch>0),
 rev INTEGER NOT NULL DEFAULT 0 CHECK(rev>=0),
 due INTEGER, expiry INTEGER NOT NULL,
 ack_rev INTEGER NOT NULL DEFAULT 0 CHECK(ack_rev BETWEEN 0 AND rev),
 closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN(0,1)),
 CHECK(closed=0 OR due IS NULL),
 CHECK(due IS NULL OR due<expiry)
);
--> statement-breakpoint
CREATE TABLE native_watch (
 grant_version TEXT PRIMARY KEY NOT NULL REFERENCES native_route_audit(version),
 scope TEXT NOT NULL REFERENCES room_clock(scope),
 anchor INTEGER NOT NULL, expiry INTEGER NOT NULL,
 period INTEGER NOT NULL CHECK(period BETWEEN 300 AND 86400),
 checked_at INTEGER, pending_seq INTEGER, retry_at INTEGER,
 CHECK((pending_seq IS NULL)=(retry_at IS NULL)),
 CHECK(anchor<expiry)
);
--> statement-breakpoint
CREATE INDEX native_watch_room ON native_watch(scope);
--> statement-breakpoint
CREATE INDEX native_report_facts ON native_reports(grant_version,fact_hash);
