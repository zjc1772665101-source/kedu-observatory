-- Each receipt belongs to a single previously P-256-authorised role. No new
-- secret, ticket, transferred authority, list of users, or retroactive grant.
CREATE TABLE native_member_release (
 grant_version TEXT PRIMARY KEY REFERENCES native_watch(grant_version),
 point TEXT NOT NULL UNIQUE CHECK(length(point)=64 AND point NOT GLOB '*[^0-9a-f]*'),
 receipt TEXT UNIQUE,
 ended_at INTEGER,
 seen INTEGER,
 edit INTEGER,
 CHECK((receipt IS NULL AND ended_at IS NULL AND seen IS NULL AND edit IS NULL)
  OR (receipt IS NOT NULL AND length(receipt)=64 AND receipt NOT GLOB '*[^0-9a-f]*'
   AND ended_at IS NOT NULL AND ended_at>0 AND seen IS NOT NULL AND seen BETWEEN 0 AND 16
   AND edit IS NOT NULL AND edit BETWEEN 0 AND 2147483645))
);
--> statement-breakpoint
-- All mutations are one SQLite statement. The surrounding batch also replaces
-- this room's desired lease, with no dependency on an HTTP result.
CREATE TRIGGER native_member_release_once BEFORE UPDATE ON native_member_release
WHEN OLD.receipt IS NOT NULL OR NEW.receipt IS NULL
  OR OLD.grant_version IS NOT NEW.grant_version OR OLD.point IS NOT NEW.point
BEGIN
 SELECT RAISE(ABORT,'RELEASE_CONFLICT');
END;
--> statement-breakpoint
CREATE TRIGGER native_member_release_apply AFTER UPDATE OF receipt ON native_member_release
WHEN OLD.receipt IS NULL AND NEW.receipt IS NOT NULL
BEGIN
 UPDATE native_route_authority SET active=0,version=NEW.receipt,updated_at=datetime(NEW.ended_at,'unixepoch')
  WHERE version=NEW.grant_version AND route_hash=NEW.grant_version AND active=1;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'RELEASE_CONFLICT') END;
 INSERT INTO native_route_audit(version,task_id,task_attempt,actor,epoch,route_hash,at,source,status)
   SELECT version,task_id,task_attempt,actor,epoch,route_hash,updated_at,'owner','revoked'
   FROM native_route_authority WHERE version=NEW.receipt AND route_hash=NEW.grant_version AND active=0;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'RELEASE_CONFLICT') END;
 -- Keep the user's previous interval, but require explicit permission before any future check.
 UPDATE native_watch SET paused=1,preference_rev=preference_rev+1,changed_at=NEW.ended_at,
    pending_seq=NULL,retry_at=NULL,edit_tag=NULL
    WHERE grant_version=NEW.grant_version AND preference_rev=NEW.edit AND on_claim=1 AND cadence_floor>=60;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'RELEASE_CONFLICT') END;
END;
