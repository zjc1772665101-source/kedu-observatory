-- No existing watch acquires any new authority. Only an explicit P-256 owner grant enables this.
ALTER TABLE native_watch ADD COLUMN on_claim INTEGER NOT NULL DEFAULT 0 CHECK(on_claim IN (0,1));
--> statement-breakpoint
CREATE TABLE native_shift_binding(
 binding TEXT PRIMARY KEY CHECK(length(binding)=64),
 sub_digest TEXT NOT NULL,
 expiry INTEGER NOT NULL,
 closed INTEGER NOT NULL CHECK(closed IN (0,1)),
 CHECK(closed=1 OR (expiry>0 AND length(sub_digest)=64))
);
