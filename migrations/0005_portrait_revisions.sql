CREATE TABLE artist_portrait_revisions (
  subject_id TEXT NOT NULL REFERENCES artist_portraits(subject_id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 2),
  webp TEXT NOT NULL,
  credit TEXT NOT NULL,
  PRIMARY KEY (subject_id, revision)
) STRICT;
