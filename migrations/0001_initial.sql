CREATE TABLE artists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  identity_key TEXT NOT NULL,
  search_key TEXT NOT NULL,
  spotify_id TEXT UNIQUE
) STRICT;

CREATE INDEX artists_by_identity ON artists (identity_key);
CREATE UNIQUE INDEX artists_without_spotify_id
  ON artists (identity_key) WHERE spotify_id IS NULL;

CREATE TABLE entries (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  artist_id TEXT NOT NULL REFERENCES artists(id),
  name TEXT NOT NULL,
  percentile REAL CHECK (percentile > 0 AND percentile <= 100),
  rank INTEGER CHECK (rank BETWEEN 1 AND 1000000000),
  year INTEGER NOT NULL CHECK (year = 2026),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  hidden_at TEXT,
  CHECK (percentile IS NOT NULL OR rank IS NOT NULL),
  UNIQUE (owner_hash, artist_id, year)
) STRICT;

CREATE INDEX entries_by_owner ON entries (owner_hash, year, updated_at DESC)
  WHERE hidden_at IS NULL;

CREATE INDEX entries_by_stage ON entries (
  artist_id, year, COALESCE(percentile, 101), COALESCE(rank, 1000000001), created_at, id
) WHERE hidden_at IS NULL;

CREATE TRIGGER limit_active_stages BEFORE INSERT ON entries
WHEN NEW.hidden_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM entries
    WHERE owner_hash = NEW.owner_hash AND artist_id = NEW.artist_id AND year = NEW.year
  )
  AND (SELECT COUNT(*) FROM entries
       WHERE owner_hash = NEW.owner_hash AND year = NEW.year AND hidden_at IS NULL) >= 5
BEGIN
  SELECT RAISE(ABORT, 'active_stage_limit');
END;

CREATE TABLE reports (
  entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  reporter_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (entry_id, reporter_hash)
) STRICT;
