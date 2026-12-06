ALTER TABLE stage_portrait_subjects ADD COLUMN spotify_id TEXT;

-- Revisit old results with the shared artist lookup and improved portrait renderer.
UPDATE stage_portrait_subjects SET next_attempt_at = 0 WHERE claim IS NULL;
UPDATE artist_portraits SET next_attempt_at = 0 WHERE webp IS NULL AND claim IS NULL;
