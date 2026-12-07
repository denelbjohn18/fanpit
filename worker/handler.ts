import { shareOrigin } from '../src/site-origin.ts';
import type { SqlDatabase } from './database.ts';
import type { FeedbackSender } from './feedback.ts';
import { portraitImage, stagePortraitStatus, warmStageMedia, type PortraitRuntime } from './portraits.ts';

const YEAR = 2026;
const PAGE_SIZE = 24;
const COOKIE_NAME = 'roll_call_session';
const MAX_JSON_BYTES = 4_096;
const MAX_FEEDBACK_LENGTH = 900;
const WRITE_WINDOW_MS = 600_000;
const SESSION_REVOCATION_MS = 600_000;
const SESSION_WRITE_LIMIT = 24;
const NETWORK_WRITE_LIMIT = 100;
const NO_ADDRESS_WRITE_LIMIT = 160;
export const ARTIST_ID = /^[a-z0-9][a-z0-9-]{0,87}$/;
const ENTRY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const UNSAFE_TEXT = /[\p{Cc}\p{Cs}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;
// The random browser session gives all its entries the same avatar, including older entries.
const AVATAR_FIELD = "(instr('0123456789abcdef', substr(owner_hash, 1, 1)) - 1) & 7 AS avatarIndex";
const ENTRY_FIELDS = `e.id, e.artist_id AS artistId, a.name AS artistName, e.name,
  e.percentile, e.rank, e.year, e.created_at AS createdAt, ${AVATAR_FIELD}`;
const RETURNED_ENTRY_FIELDS = `id, artist_id AS artistId, name, percentile, rank, year, created_at AS createdAt, ${AVATAR_FIELD}`;
const SORT_FIELDS = 'COALESCE(e.percentile, 101), COALESCE(e.rank, 1000000001), e.created_at, e.id';
const SESSION_REVOKED = 'EXISTS (SELECT 1 FROM write_rate_limits WHERE bucket = ? AND expires_at > ?)';
const SESSION_REVOKED_MESSAGE = 'This browser’s Fan Pit data was deleted. Please try again.';

interface Entry {
  id: string;
  artistId: string;
  artistName: string;
  name: string;
  percentile: number | null;
  rank: number | null;
  year: number;
  createdAt: string;
  avatarIndex: number;
}

interface ArtistSummary {
  id: string;
  name: string;
  count: number;
  spotifyId?: string | null;
}

interface ArtistRecord {
  id: string;
  name: string;
  identityKey: string;
  spotifyId: string | null;
}

type Cursor = [percentile: number, rank: number, createdAt: string, id: string];

class RequestError extends Error {
  readonly status: number;
  readonly retryAfter?: number;

  constructor(status: number, message: string, retryAfter?: number) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
}

function requestText(value: unknown, field: string, max: number) {
  if (typeof value !== 'string' || UNSAFE_TEXT.test(value)) {
    throw new RequestError(400, `Enter a valid ${field}.`);
  }
  const normalized = value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  if (!normalized || Array.from(normalized).length > max) {
    throw new RequestError(400, `Enter a ${field} of 1 to ${max} characters.`);
  }
  return normalized;
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
    throw new RequestError(415, 'Send a JSON request.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, 'Send a JSON request.');
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
  let received = 0;
  let text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_JSON_BYTES) throw new RequestError(413, 'The request is too large.');
      text += decoder.decode(value, { stream: true });
    }
    const parsed: unknown = JSON.parse(text + decoder.decode());
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch (error) {
    if (error instanceof RequestError) {
      await reader.cancel();
      throw error;
    }
  } finally {
    reader.releaseLock();
  }
  throw new RequestError(400, 'Send a valid JSON object.');
}

function requireSameOrigin(request: Request, url: URL) {
  const origin = request.headers.get('origin');
  if ((origin && origin !== url.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new RequestError(403, 'Make this change from fanPit.');
  }
}

function session(request: Request) {
  const cookies = request.headers.get('cookie') ?? '';
  const token = cookies.split(';').map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${COOKIE_NAME}=`))?.slice(COOKIE_NAME.length + 1);
  return token && ENTRY_ID.test(token) ? token : null;
}

function setSession(response: Response, token: string | null, url: URL) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  const maxAge = token ? 31_536_000 : 0;
  response.headers.set('set-cookie', `${COOKIE_NAME}=${token ?? ''}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`);
  return response;
}

async function hashToken(token: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function deletionKey(token: string) {
  return hashToken(`deleted-session:${token}`);
}

async function allowWrite(request: Request, url: URL, db: SqlDatabase, remoteAddress?: string | null, feedback = false) {
  const now = Date.now();
  const expiresAt = (Math.floor(now / WRITE_WINDOW_MS) + 1) * WRITE_WINDOW_MS;
  const address = remoteAddress?.split(',', 1)[0].trim().toLowerCase();
  const hasAddress = address && /^[0-9a-f:.]{3,45}$/.test(address) && /[.:]/.test(address);
  const token = session(request);
  const scope = `${url.hostname}:${expiresAt}${feedback ? ':feedback' : ''}`;
  const [networkKey, sessionKey] = await Promise.all([
    hashToken(`${scope}:address:${hasAddress ? address : 'unavailable'}`),
    token ? hashToken(`${scope}:session:${token}`) : null,
  ]);
  const networkLimit = feedback ? (hasAddress ? 5 : 12) : (hasAddress ? NETWORK_WRITE_LIMIT : NO_ADDRESS_WRITE_LIMIT);
  const keys = [networkKey, networkLimit];
  if (sessionKey) keys.push(sessionKey, feedback ? 3 : SESSION_WRITE_LIMIT);
  const keySlots = sessionKey ? '(?, ?), (?, ?)' : '(?, ?)';
  const [result] = await db.batch<{ bucket: string }>([
    db.prepare(`WITH candidates(bucket, ceiling) AS (VALUES ${keySlots}),
      admitted AS MATERIALIZED (
        SELECT NOT EXISTS (
          SELECT 1 FROM candidates c JOIN write_rate_limits r ON r.bucket = c.bucket
          WHERE r.hits >= c.ceiling
        ) AS allowed
      )
      INSERT INTO write_rate_limits (bucket, hits, expires_at)
      SELECT c.bucket, 1, ? FROM candidates c CROSS JOIN admitted a WHERE a.allowed
      ON CONFLICT (bucket) DO UPDATE SET hits = write_rate_limits.hits + 1
      RETURNING bucket`)
      .bind(...keys, expiresAt),
    db.prepare(`DELETE FROM write_rate_limits WHERE bucket IN (
      SELECT bucket FROM write_rate_limits WHERE expires_at <= ? ORDER BY expires_at LIMIT 100
    )`).bind(now),
  ]);
  if (!result.results.length) {
    const message = feedback ? 'Too many feedback messages. Try again soon.' : 'Too many changes in a short time. Try again soon.';
    throw new RequestError(429, message, Math.max(1, Math.ceil((expiresAt - now) / 1_000)));
  }
}

function searchKey(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

function identityKey(text: string) {
  return text.normalize('NFKC').toLowerCase();
}

function spotifyIdFrom(value: unknown) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string' && value.length <= 300) {
    try {
      const url = new URL(value);
      const match = /^\/(?:intl-[A-Za-z-]+\/)?artist\/([A-Za-z0-9]{22})\/?$/.exec(url.pathname);
      if (url.protocol === 'https:' && url.host === 'open.spotify.com' && !url.username && !url.password && match) {
        return match[1];
      }
    } catch {
      // Fall through to the same message for every invalid URL.
    }
  }
  throw new RequestError(400, 'Use a public Spotify artist link.');
}

async function resolveArtist(db: SqlDatabase, name: string, selectedId: unknown, spotifyId: string | null) {
  const identity = identityKey(name);
  const fields = 'a.id, a.name, a.identity_key AS identityKey, COALESCE(a.spotify_id, m.spotify_id) AS spotifyId';
  const artists = 'artists a LEFT JOIN stage_portrait_subjects m ON m.artist_id = a.id';
  if (selectedId !== undefined && selectedId !== null && selectedId !== '') {
    if (typeof selectedId !== 'string' || !ARTIST_ID.test(selectedId)) {
      throw new RequestError(400, 'Select a valid artist.');
    }
    const artist = await db.prepare(`SELECT ${fields} FROM ${artists} WHERE a.id = ?`)
      .bind(selectedId).first<ArtistRecord>();
    if (!artist || artist.identityKey !== identity || (spotifyId && spotifyId !== artist.spotifyId)) {
      throw new RequestError(409, 'The artist details do not match the selected stage.');
    }
    return artist;
  }

  if (!spotifyId) {
    const { results } = await db.prepare(`SELECT ${fields} FROM ${artists} WHERE a.identity_key = ? LIMIT 2`)
      .bind(identity).all<ArtistRecord>();
    if (results.length > 1) throw new RequestError(409, 'Choose the artist stage or include its Spotify link.');
    if (results[0]) return results[0];
  } else {
    const artist = await db.prepare(`SELECT ${fields} FROM ${artists} WHERE a.spotify_id = ? OR (
      a.spotify_id IS NULL AND a.identity_key = ? AND m.spotify_id = ?
    ) ORDER BY a.spotify_id IS NULL LIMIT 1`).bind(spotifyId, identity, spotifyId).first<ArtistRecord>();
    if (artist && artist.identityKey !== identity) {
      throw new RequestError(409, 'The Spotify link belongs to a stage listed under a different name.');
    }
    if (artist) return artist;
  }

  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO artists (id, name, identity_key, search_key, spotify_id)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
    .bind(id, name, identity, searchKey(name), spotifyId).run();
  const artist = spotifyId
    ? await db.prepare(`SELECT ${fields} FROM ${artists} WHERE a.spotify_id = ?`).bind(spotifyId).first<ArtistRecord>()
    : await db.prepare(`SELECT ${fields} FROM ${artists} WHERE a.identity_key = ? AND a.spotify_id IS NULL`)
      .bind(identity).first<ArtistRecord>();
  if (!artist || artist.identityKey !== identity) {
    throw new RequestError(409, 'The Spotify link belongs to a stage listed under a different name.');
  }
  return artist;
}

function parseClaim(body: Record<string, unknown>) {
  const name = requestText(body.name, 'display name', 36);
  const artistName = requestText(body.artistName, 'artist name', 100);
  const spotifyId = spotifyIdFrom(body.artistUrl);
  const { percentile, rank, year } = body;
  if (year !== YEAR) throw new RequestError(400, 'Only 2026 entries are open.');
  if (percentile !== null && (typeof percentile !== 'number' || !Number.isFinite(percentile) || percentile <= 0 || percentile > 100)) {
    throw new RequestError(400, 'Enter a Top Fan percentage between 0 and 100.');
  }
  if (rank !== null && (typeof rank !== 'number' || !Number.isInteger(rank) || rank < 1 || rank > 1_000_000_000)) {
    throw new RequestError(400, 'Enter a valid Global Fan rank.');
  }
  if (percentile === null && rank === null) {
    throw new RequestError(400, 'Enter a Top Fan percentage or Global Fan rank.');
  }
  return { name, artistName, artistId: body.artistId, spotifyId, percentile, rank };
}

async function addEntry(request: Request, url: URL, db: SqlDatabase, portraits?: PortraitRuntime) {
  const body = await readJson(request);
  const claim = parseClaim(body);
  const existingSession = session(request);
  const token = existingSession ?? crypto.randomUUID();
  const [ownerHash, revokedKey] = await Promise.all([hashToken(token), deletionKey(token)]);
  const artist = await resolveArtist(db, claim.artistName, claim.artistId, claim.spotifyId);
  const time = Date.now();
  const now = new Date(time).toISOString();
  const preserveMissingStats = body.preserveMissingStats === true ? 1 : 0;
  let entry: Omit<Entry, 'artistName'> | null;
  try {
    entry = await db.prepare(`INSERT INTO entries
      (id, owner_hash, artist_id, name, percentile, rank, year, created_at, updated_at)
      SELECT ?, ?, ?, COALESCE((SELECT name FROM fan_profiles WHERE owner_hash = ?), ?), ?, ?, ?, ?, ?
      WHERE NOT ${SESSION_REVOKED}
      ON CONFLICT (owner_hash, artist_id, year) DO UPDATE SET
        name = excluded.name,
        percentile = COALESCE(excluded.percentile, CASE WHEN ? THEN entries.percentile END),
        rank = COALESCE(excluded.rank, CASE WHEN ? THEN entries.rank END),
        updated_at = excluded.updated_at
      WHERE entries.hidden_at IS NULL
      RETURNING ${RETURNED_ENTRY_FIELDS}`)
      .bind(crypto.randomUUID(), ownerHash, artist.id, ownerHash, claim.name, claim.percentile, claim.rank,
        YEAR, now, now, revokedKey, time, preserveMissingStats, preserveMissingStats)
      .first<Omit<Entry, 'artistName'>>();
  } catch (error) {
    if (error instanceof Error && error.message.includes('active_stage_limit')) {
      throw new RequestError(409, 'You can be on up to five artist stages. Leave one to join another.');
    }
    throw error;
  }
  if (!entry) {
    const revoked = await db.prepare(`SELECT ${SESSION_REVOKED} AS revoked`).bind(revokedKey, time).first<{ revoked: number }>();
    throw new RequestError(409, revoked?.revoked ? SESSION_REVOKED_MESSAGE : 'This entry is unavailable.');
  }
  warmStageMedia(db, artist, portraits);
  console.info(JSON.stringify({ event: 'card_published', fromSharedStage: body.sharedStageId === artist.id }));
  const response = json({ entry: { ...entry, artistName: artist.name } });
  return existingSession ? response : setSession(response, token, url);
}

async function editEntry(request: Request, db: SqlDatabase, id: string, portraits?: PortraitRuntime) {
  const token = session(request);
  if (!token) throw new RequestError(404, 'Entry not found.');
  const owner = [id, await hashToken(token), YEAR] as const;
  const ownedEntry = 'id = ? AND owner_hash = ? AND year = ? AND hidden_at IS NULL';
  const existing = await db.prepare(`SELECT id FROM entries WHERE ${ownedEntry}`).bind(...owner).first();
  if (!existing) throw new RequestError(404, 'Entry not found.');

  const claim = parseClaim(await readJson(request));
  const artist = await resolveArtist(db, claim.artistName, claim.artistId, claim.spotifyId);
  let entry: Omit<Entry, 'artistName'> | null;
  try {
    entry = await db.prepare(`UPDATE entries SET artist_id = ?,
      name = COALESCE((SELECT name FROM fan_profiles WHERE owner_hash = entries.owner_hash), ?),
      percentile = ?, rank = ?, updated_at = ?
      WHERE ${ownedEntry} RETURNING ${RETURNED_ENTRY_FIELDS}`)
      .bind(artist.id, claim.name, claim.percentile, claim.rank, new Date().toISOString(), ...owner)
      .first<Omit<Entry, 'artistName'>>();
  } catch (error) {
    if (error instanceof Error && error.message.includes('UNIQUE constraint failed: entries.owner_hash, entries.artist_id, entries.year')) {
      throw new RequestError(409, 'You already have a card for this artist.');
    }
    throw error;
  }
  if (!entry) throw new RequestError(404, 'Entry not found.');
  warmStageMedia(db, artist, portraits);
  return json({ entry: { ...entry, artistName: artist.name } });
}

type FestivalRow = ((Entry & { updatedAt: string }) | { id: null }) & { profileName: string | null };

function festivalQuery(db: SqlDatabase, ownerHash: string) {
  return db.prepare(`SELECT ${ENTRY_FIELDS}, e.updated_at AS updatedAt,
    (SELECT name FROM fan_profiles WHERE owner_hash = owner.hash) AS profileName
    FROM (SELECT ? AS hash) owner
    LEFT JOIN entries e
      ON e.owner_hash = owner.hash AND e.year = ? AND e.hidden_at IS NULL
    LEFT JOIN artists a ON a.id = e.artist_id
    ORDER BY e.created_at, e.id`).bind(ownerHash, YEAR);
}

function festivalResponse(rows: FestivalRow[]) {
  const entries = rows.filter(row => row.id !== null);
  const latest = entries.reduce<(typeof entries)[number] | null>((current, row) => {
    if (!current || row.updatedAt > current.updatedAt || (row.updatedAt === current.updatedAt && row.id > current.id)) return row;
    return current;
  }, null);
  const profileName = rows[0]?.profileName;
  return json({
    name: profileName ?? latest?.name ?? null,
    entries: entries.map(({ updatedAt, profileName, ...entry }) => entry),
    ...(profileName ? { nameLocked: true } : {}),
  });
}

async function getMe(request: Request, db: SqlDatabase) {
  const token = session(request);
  if (!token) return json({ name: null, entries: [] });
  const { results } = await festivalQuery(db, await hashToken(token)).all<FestivalRow>();
  return festivalResponse(results);
}

async function renameMe(request: Request, url: URL, db: SqlDatabase) {
  const name = requestText((await readJson(request)).name, 'display name', 36);
  const existingSession = session(request);
  const token = existingSession ?? crypto.randomUUID();
  const [ownerHash, revokedKey] = await Promise.all([hashToken(token), deletionKey(token)]);
  const time = Date.now();
  const [saved, , { results }] = await db.batch<FestivalRow>([
    db.prepare(`INSERT INTO fan_profiles (owner_hash, name) SELECT ?, ? WHERE NOT ${SESSION_REVOKED}
      ON CONFLICT (owner_hash) DO UPDATE SET name = excluded.name`).bind(ownerHash, name, revokedKey, time),
    db.prepare(`UPDATE entries SET name = ? WHERE owner_hash = ? AND NOT ${SESSION_REVOKED}`)
      .bind(name, ownerHash, revokedKey, time),
    festivalQuery(db, ownerHash),
  ]);
  if (!saved.meta.changes) throw new RequestError(409, SESSION_REVOKED_MESSAGE);
  const response = festivalResponse(results);
  return existingSession ? response : setSession(response, token, url);
}

async function deleteMe(request: Request, url: URL, db: SqlDatabase, remoteAddress?: string | null) {
  const token = session(request);
  if (token) {
    await allowWrite(request, url, db, remoteAddress);
    const [owner, revokedKey] = await Promise.all([hashToken(token), deletionKey(token)]);
    await db.batch([
      // Keep in-flight writes from recreating data after this transaction commits.
      db.prepare(`INSERT INTO write_rate_limits (bucket, hits, expires_at) VALUES (?, 1, ?)
        ON CONFLICT (bucket) DO UPDATE SET expires_at = MAX(write_rate_limits.expires_at, excluded.expires_at)`)
        .bind(revokedKey, Date.now() + SESSION_REVOCATION_MS),
      db.prepare(`DELETE FROM reports WHERE reporter_hash = ? OR entry_id IN (SELECT id FROM entries WHERE owner_hash = ?)`)
        .bind(owner, owner),
      db.prepare('DELETE FROM entries WHERE owner_hash = ?').bind(owner),
      db.prepare('DELETE FROM fan_profiles WHERE owner_hash = ?').bind(owner),
    ]);
  }
  return setSession(json({ ok: true }), null, url);
}

async function getArtists(url: URL, db: SqlDatabase) {
  const input = url.searchParams.get('q') ?? '';
  const query = input.trim() ? searchKey(requestText(input, 'search term', 100)) : '';
  const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
  const { results: artists } = await db.prepare(`SELECT a.id, a.name, COUNT(e.id) AS count
    FROM artists a JOIN entries e ON e.artist_id = a.id
    WHERE e.year = ? AND e.hidden_at IS NULL AND a.search_key LIKE ? ESCAPE '\\'
    GROUP BY a.id
    ORDER BY CASE WHEN a.search_key = ? THEN 0 ELSE 1 END, count DESC, a.search_key, a.id
    LIMIT 24`)
    .bind(YEAR, pattern, query).all<ArtistSummary>();
  return json({ artists });
}

function getArtist(db: SqlDatabase, artistId: string) {
  return db.prepare(`SELECT a.id, a.name, COALESCE(a.spotify_id, m.spotify_id) AS spotifyId, COUNT(e.id) AS count FROM artists a
    LEFT JOIN stage_portrait_subjects m ON m.artist_id = a.id
    LEFT JOIN entries e ON e.artist_id = a.id AND e.year = ? AND e.hidden_at IS NULL
    WHERE a.id = ? GROUP BY a.id`).bind(YEAR, artistId).first<ArtistSummary>();
}

function parseCursor(value: string): Cursor | null {
  if (!value) return null;
  try {
    if (value.length > 200) throw new Error();
    const decoded: unknown = JSON.parse(atob(value.replace(/-/g, '+').replace(/_/g, '/')));
    if (Array.isArray(decoded) && decoded.length === 4) {
      const [percentile, rank, createdAt, id] = decoded;
      if (typeof percentile === 'number' && percentile > 0 && percentile <= 101 &&
          Number.isInteger(rank) && rank >= 1 && rank <= 1_000_000_001 &&
          typeof createdAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(createdAt) &&
          typeof id === 'string' && ENTRY_ID.test(id)) return [percentile, rank, createdAt, id];
    }
  } catch {
    // Invalid encodings and values get the same client response.
  }
  throw new RequestError(400, 'This stage cursor is invalid.');
}

function cursorFor(entry: Entry) {
  return btoa(JSON.stringify([entry.percentile ?? 101, entry.rank ?? 1_000_000_001, entry.createdAt, entry.id]))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getStage(url: URL, db: SqlDatabase, artistId: string) {
  const cursor = parseCursor(url.searchParams.get('cursor') ?? '');
  const pins = Array.from(new Set((url.searchParams.get('pins') ?? '').split(',').filter((id) => ENTRY_ID.test(id)))).slice(0, 5);
  const fromStage = `SELECT ${ENTRY_FIELDS} FROM entries e JOIN artists a ON a.id = e.artist_id
    WHERE e.artist_id = ? AND e.year = ? AND e.hidden_at IS NULL`;
  const list = db.prepare(`${fromStage} ${cursor ? `AND (${SORT_FIELDS}) > (?, ?, ?, ?)` : ''}
    ORDER BY ${SORT_FIELDS} LIMIT ?`).bind(artistId, YEAR, ...(cursor ?? []), PAGE_SIZE + 1);
  const highlighted = pins.length > 0
    ? db.prepare(`${fromStage} AND e.id IN (${pins.map(() => '?').join(', ')})`)
      .bind(artistId, YEAR, ...pins).all<Entry>()
    : null;
  const [artist, page, pinned] = await Promise.all([getArtist(db, artistId), list.all<Entry>(), highlighted]);
  if (!artist) throw new RequestError(404, 'Artist stage not found.');
  const { spotifyId, ...stageArtist } = artist;
  const entries = page.results.slice(0, PAGE_SIZE);
  const nextCursor = page.results.length > PAGE_SIZE ? cursorFor(entries[entries.length - 1]) : null;
  const records = pinned?.results ?? [];
  records.sort((first, second) => pins.indexOf(first.id) - pins.indexOf(second.id));
  return json({ artist: spotifyId ? { ...stageArtist, spotifyId } : stageArtist, entries, nextCursor, highlighted: records });
}

async function deleteEntry(request: Request, db: SqlDatabase, id: string) {
  const token = session(request);
  if (!token) throw new RequestError(404, 'Entry not found.');
  const result = await db.prepare('DELETE FROM entries WHERE id = ? AND owner_hash = ? AND hidden_at IS NULL')
    .bind(id, await hashToken(token)).run();
  if (!result.meta.changes) throw new RequestError(404, 'Entry not found.');
  return json({ ok: true });
}

async function reportEntry(request: Request, url: URL, db: SqlDatabase, id: string) {
  const reason = requestText((await readJson(request)).reason, 'report reason', 240);
  const existingSession = session(request);
  const token = existingSession ?? crypto.randomUUID();
  const [reporterHash, revokedKey] = await Promise.all([hashToken(token), deletionKey(token)]);
  const time = Date.now();
  const [, lookup] = await db.batch<{ ownerHash: string | null; revoked: number }>([
    db.prepare(`INSERT INTO reports (entry_id, reporter_hash, reason, created_at)
      SELECT id, ?, ?, ? FROM entries WHERE id = ? AND hidden_at IS NULL AND owner_hash != ?
        AND NOT ${SESSION_REVOKED}
      ON CONFLICT (entry_id, reporter_hash) DO NOTHING`)
      .bind(reporterHash, reason, new Date(time).toISOString(), id, reporterHash, revokedKey, time),
    db.prepare(`SELECT (SELECT owner_hash FROM entries WHERE id = ? AND hidden_at IS NULL) AS ownerHash,
      ${SESSION_REVOKED} AS revoked`).bind(id, revokedKey, time),
  ]);
  const { ownerHash: targetOwner, revoked } = lookup.results[0];
  if (revoked) throw new RequestError(409, SESSION_REVOKED_MESSAGE);
  if (!targetOwner) throw new RequestError(404, 'Entry not found.');
  if (targetOwner === reporterHash) throw new RequestError(400, 'You can remove your own entry from your stages.');
  const response = json({ ok: true });
  return existingSession ? response : setSession(response, token, url);
}

function escapeHtml(input: string) {
  return input.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);
}

export async function stageMetadata(url: URL, db: SqlDatabase, artistId: string) {
  if (!ARTIST_ID.test(artistId)) return null;
  let artist: ArtistSummary | null;
  try {
    artist = await getArtist(db, artistId);
  } catch (error) {
    console.error('Stage metadata lookup failed', error instanceof Error ? error.name : 'UnknownError');
    return null;
  }
  if (!artist) return null;
  const title = escapeHtml(`${artist.name} Stage | fanPit`);
  const description = escapeHtml(`See the ${artist.name} fans on the 2026 stage and add your Wrapped rank.`);
  const origin = shareOrigin(url.origin);
  const canonical = escapeHtml(new URL(`/stage/${artist.id}/2026`, origin).href);
  const image = escapeHtml(new URL('/share.png', origin).href);
  return `<title>${title}</title><link rel="canonical" href="${canonical}">
    <meta name="description" content="${description}">
    <meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
    <meta property="og:url" content="${canonical}"><meta property="og:image" content="${image}">
    <meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${description}">`;
}

async function submitFeedback(
  request: Request,
  url: URL,
  db: SqlDatabase,
  remoteAddress: string | null | undefined,
  send: FeedbackSender | undefined,
) {
  requireSameOrigin(request, url);
  const { message, submissionId } = await readJson(request);
  const text = typeof message === 'string' ? message.replace(/\r\n?/g, '\n').trim() : '';
  if (!text || text.length > MAX_FEEDBACK_LENGTH || UNSAFE_TEXT.test(text.replace(/[\n\t]/g, ''))) {
    throw new RequestError(400, `Enter a message of 1 to ${MAX_FEEDBACK_LENGTH} characters.`);
  }
  if (typeof submissionId !== 'string' || !ENTRY_ID.test(submissionId)) {
    throw new RequestError(400, 'This feedback could not be submitted. Please try again.');
  }
  if (!send) throw new RequestError(503, 'Feedback is temporarily unavailable. Please try again later.');
  await allowWrite(request, url, db, remoteAddress, true);
  try {
    await send({ message: text, submissionId });
  } catch {
    console.warn('Feedback email delivery failed');
    throw new RequestError(503, 'Feedback couldn’t be sent. Please try again.');
  }
  return json({ ok: true });
}

export async function handleApiRequest(
  request: Request,
  db: SqlDatabase,
  path?: string,
  remoteAddress?: string | null,
  portraits?: PortraitRuntime,
  sendFeedback?: FeedbackSender,
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = path ?? url.pathname;
  const { method } = request;
  try {
    if (method === 'GET' && pathname === '/api/artists') return await getArtists(url, db);
    if (method === 'GET' && pathname === '/api/me') return await getMe(request, db);
    if (method === 'PATCH' && pathname === '/api/me') {
      requireSameOrigin(request, url);
      await allowWrite(request, url, db, remoteAddress);
      return await renameMe(request, url, db);
    }
    if (method === 'DELETE' && pathname === '/api/me') {
      requireSameOrigin(request, url);
      return await deleteMe(request, url, db, remoteAddress);
    }
    if (method === 'GET') {
      const asset = /^\/api\/portraits\/(Q\d+)\/v([1-9]\d{0,8})\.webp$/.exec(pathname);
      if (asset) {
        const response = await portraitImage(db, asset[1], Number(asset[2]));
        if (response) return response;
        throw new RequestError(404, 'Portrait not found.');
      }
      const portrait = /^\/api\/stage\/([a-z0-9-]+)\/portrait$/.exec(pathname);
      if (portrait && ARTIST_ID.test(portrait[1])) {
        const artist = await db.prepare(`SELECT a.id, a.name, a.spotify_id AS spotifyId FROM artists a
          WHERE a.id = ? AND EXISTS (
            SELECT 1 FROM entries e WHERE e.artist_id = a.id AND e.year = ? AND e.hidden_at IS NULL
          )`).bind(portrait[1], YEAR).first<Pick<ArtistSummary, 'id' | 'name' | 'spotifyId'>>();
        if (!artist) return json({ status: 'unavailable' });
        return json(await stagePortraitStatus(db, artist, portraits));
      }
    }
    if (method === 'POST' && pathname === '/api/feedback') {
      return await submitFeedback(request, url, db, remoteAddress, sendFeedback);
    }
    if (method === 'POST' && pathname === '/api/entries') {
      requireSameOrigin(request, url);
      await allowWrite(request, url, db, remoteAddress);
      return await addEntry(request, url, db, portraits);
    }

    const stage = /^\/api\/stage\/([a-z0-9-]+)\/2026$/.exec(pathname);
    if (method === 'GET' && stage && ARTIST_ID.test(stage[1])) {
      const start = performance.now();
      const response = await getStage(url, db, stage[1]);
      const shared = url.searchParams.get('visit') === 'shared';
      if (shared || !url.search) {
        console.info(JSON.stringify({ event: shared ? 'shared_stage_opened' : 'stage_loaded', durationMs: Math.round(performance.now() - start) }));
      }
      return response;
    }
    const entry = /^\/api\/entries\/([0-9a-f-]+)(\/report)?$/.exec(pathname);
    if (entry && ENTRY_ID.test(entry[1])) {
      if (method === 'PATCH' && !entry[2]) {
        requireSameOrigin(request, url);
        await allowWrite(request, url, db, remoteAddress);
        return await editEntry(request, db, entry[1], portraits);
      }
      if (method === 'DELETE' && !entry[2]) {
        requireSameOrigin(request, url);
        await allowWrite(request, url, db, remoteAddress);
        return await deleteEntry(request, db, entry[1]);
      }
      if (method === 'POST' && entry[2]) {
        requireSameOrigin(request, url);
        await allowWrite(request, url, db, remoteAddress);
        return await reportEntry(request, url, db, entry[1]);
      }
    }
    throw new RequestError(404, 'This endpoint does not exist.');
  } catch (error) {
    if (error instanceof RequestError) {
      const response = json({ error: error.message }, error.status);
      if (error.retryAfter !== undefined) response.headers.set('retry-after', String(error.retryAfter));
      return response;
    }
    console.error('API request failed', { method, path: pathname, error: error instanceof Error ? error.name : 'UnknownError' });
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
}
