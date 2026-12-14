CREATE TABLE snapshot (
  slot INTEGER PRIMARY KEY CHECK(slot = 1),
  revision INTEGER NOT NULL CHECK(revision >= 1),
  record TEXT NOT NULL
);
