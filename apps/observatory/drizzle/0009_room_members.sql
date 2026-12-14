-- Parallel, bounded room for a different feature lane. Legacy grants/claims stay byte-identical.
ALTER TABLE room_clock ADD COLUMN room_binding TEXT;
--> statement-breakpoint
ALTER TABLE room_clock ADD COLUMN cohort TEXT;
--> statement-breakpoint
CREATE TABLE report_member (
  grant_version TEXT NOT NULL PRIMARY KEY REFERENCES native_route_audit(version),
  slots TEXT NOT NULL CHECK(json_valid(slots) AND json_type(slots)='array' AND json_array_length(slots) BETWEEN 1 AND 16)
);
--> statement-breakpoint
-- One authenticated wake may reserve several grants. Primary and unique keys fence both replay variants.
CREATE TABLE room_claim_member (
  scope TEXT NOT NULL REFERENCES room_clock(scope),
  room_epoch INTEGER NOT NULL,
  rev INTEGER NOT NULL,
  nonce TEXT NOT NULL CHECK(length(nonce)=36),
  grant_version TEXT NOT NULL REFERENCES report_member(grant_version),
  seq INTEGER NOT NULL, at_claim INTEGER NOT NULL, claim_id TEXT NOT NULL,
  checked_at INTEGER, checked_revision INTEGER,
  PRIMARY KEY(scope,room_epoch,rev,grant_version),
  UNIQUE(scope,room_epoch,nonce,grant_version),
  CHECK((checked_at IS NULL)=(checked_revision IS NULL))
);
