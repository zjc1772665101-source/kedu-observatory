-- Owner processing marks only. Never a job state, schedule, or acceptance receipt.
CREATE TABLE IF NOT EXISTS task_triage (
  owner_hash TEXT NOT NULL CHECK(length(owner_hash) = 64),
  stream TEXT NOT NULL CHECK(length(stream) BETWEEN 1 AND 40),
  task_id TEXT NOT NULL CHECK(length(task_id) BETWEEN 1 AND 40),
  task_attempt INTEGER NOT NULL CHECK(typeof(task_attempt) = 'integer' AND task_attempt BETWEEN 1 AND 99999),
  state TEXT NOT NULL CHECK(state IN ('handled', 'snoozed', 'none')),
  until_ms INTEGER,
  revision INTEGER NOT NULL CHECK(typeof(revision) = 'integer' AND revision BETWEEN 1 AND 9007199254740991),
  CHECK((state = 'snoozed' AND typeof(until_ms) = 'integer' AND until_ms BETWEEN 1 AND 253402300799999)
        OR (state <> 'snoozed' AND until_ms IS NULL)),
  PRIMARY KEY(owner_hash, stream, task_id, task_attempt)
);
