-- Additive only: do not rewrite deployed 0006, drop tables, backfill or restart existing watches.
-- A short-period row uses 300 as the old-schema compatibility value, not a second schedule.
-- For old and new records the only effective cadence is coalesce(short_period, period).
ALTER TABLE native_watch ADD COLUMN short_period INTEGER
 CHECK(short_period IS NULL OR (typeof(short_period)='integer' AND short_period BETWEEN 60 AND 299 AND period=300));
