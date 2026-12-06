CREATE TABLE artist_portraits (
  subject_id TEXT PRIMARY KEY,
  claim TEXT,
  next_attempt_at INTEGER NOT NULL,
  webp TEXT,
  credit TEXT,
  CHECK ((webp IS NULL) = (credit IS NULL))
) STRICT;

CREATE TABLE stage_portrait_subjects (
  artist_id TEXT PRIMARY KEY REFERENCES artists(id) ON DELETE CASCADE,
  subject_id TEXT,
  claim TEXT,
  next_attempt_at INTEGER NOT NULL
) STRICT;
