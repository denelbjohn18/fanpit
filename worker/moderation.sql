-- Review reports in the intended production database console. It lists only visible entries.
SELECT e.id, e.name, a.name AS artist, r.reason, r.created_at
FROM reports r
JOIN entries e ON e.id = r.entry_id
JOIN artists a ON a.id = e.artist_id
WHERE e.hidden_at IS NULL
ORDER BY r.created_at DESC;

-- To hide one reviewed entry, replace 'ENTRY_ID' with the selected report's entry id first.
-- UPDATE entries SET hidden_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
-- WHERE id = 'ENTRY_ID' AND hidden_at IS NULL;
