ALTER TABLE stage_portrait_subjects ADD COLUMN is_band INTEGER CHECK (is_band IN (0, 1));

-- Refresh verified identities that were cached before the act type was stored.
UPDATE stage_portrait_subjects SET next_attempt_at = 0 WHERE subject_id IS NOT NULL AND claim IS NULL;
