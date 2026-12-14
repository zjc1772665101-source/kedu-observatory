-- Optional immutable evidence for a native-only verified report.
-- A pre-existing service or actor row remains NULL. No background work, no backfill.
ALTER TABLE native_reports ADD COLUMN capsule_mark TEXT
 CHECK(capsule_mark IS NULL OR (length(capsule_mark)=64 AND capsule_mark NOT GLOB '*[^0-9a-f]*'));
