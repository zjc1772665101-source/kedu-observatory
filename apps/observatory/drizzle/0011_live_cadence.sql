-- Additive only. A null floor preserves original EF13 grants, which are never adjustable.
ALTER TABLE native_watch ADD COLUMN cadence_floor INTEGER CHECK(cadence_floor IS NULL OR cadence_floor BETWEEN 60 AND 600);
--> statement-breakpoint
ALTER TABLE native_watch ADD COLUMN paused INTEGER NOT NULL DEFAULT 0 CHECK(paused IN (0,1));
--> statement-breakpoint
ALTER TABLE native_watch ADD COLUMN preference_rev INTEGER NOT NULL DEFAULT 0 CHECK(preference_rev>=0);
--> statement-breakpoint
ALTER TABLE native_watch ADD COLUMN changed_at INTEGER;
--> statement-breakpoint
ALTER TABLE native_watch ADD COLUMN edit_tag TEXT;
--> statement-breakpoint
CREATE INDEX native_watch_scoped ON native_watch(scope,expiry);

