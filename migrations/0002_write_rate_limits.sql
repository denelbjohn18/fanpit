CREATE TABLE write_rate_limits (
  bucket TEXT PRIMARY KEY,
  hits INTEGER NOT NULL CHECK (hits BETWEEN 1 AND 200),
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX write_rate_limits_expiry ON write_rate_limits (expires_at);
