-- One current reporting route per task; epoch and owner remain in native_route_authority.
-- Grant provenance retained independently of the current config. No tickets, text or caller IDs.
CREATE TABLE report_provenance (
 grant_version TEXT PRIMARY KEY NOT NULL REFERENCES native_route_audit(version),
 authority TEXT NOT NULL CHECK(authority IN('delegated','witness')),
 stream TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE report_claim (
 scope TEXT NOT NULL REFERENCES room_clock(scope),
 epoch INTEGER NOT NULL, rev INTEGER NOT NULL,
 nonce TEXT NOT NULL CHECK(length(nonce)=36),
 grant_version TEXT NOT NULL REFERENCES native_route_audit(version),
 seq INTEGER NOT NULL CHECK(seq>=0),
 claimed_at INTEGER NOT NULL, checked_at INTEGER, checked_revision INTEGER,
 PRIMARY KEY(scope,epoch,rev),
 UNIQUE(scope,epoch,nonce),
 CHECK((checked_at IS NULL)=(checked_revision IS NULL))
);
