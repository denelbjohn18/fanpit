import type { SqlDatabase } from './database.ts';
import type { PortraitCredit } from '../src/types.ts';

export interface PortraitProcessor {
  resolve(artist: { name: string; spotifyId: string | null; subject?: string | null }):
    Promise<{ subject: string; spotifyId: string | null; isBand: boolean } | null>;
  render(subject: string): Promise<{ webp: string; credit: PortraitCredit } | null>;
}

export interface PortraitRuntime extends PortraitProcessor {
  waitUntil(promise: Promise<void>): void;
}

const subjectPattern = /^Q[1-9]\d{0,14}$/;
const spotifyIdPattern = /^[A-Za-z0-9]{22}$/;
const lease = 120_000;
const retryLater = 60 * 60 * 1000;
const retryUnavailable = 7 * 24 * retryLater;

type Job = { claim: string | null; nextAttempt: number };
type StageArtist = { id: string; name: string; spotifyId?: string | null };
type Mapping = Job & { subject: string | null; spotifyId: string | null; isBand: number | null };
type Portrait = Job & { credit: string | null; revision: number };

async function generate(
  db: SqlDatabase,
  processor: PortraitProcessor,
  subject: string,
) {
  const now = Date.now();
  const claim = crypto.randomUUID();
  const acquired = await db.prepare(`INSERT INTO artist_portraits (subject_id, claim, next_attempt_at)
    VALUES (?, ?, ?) ON CONFLICT (subject_id) DO UPDATE
    SET claim = excluded.claim, next_attempt_at = excluded.next_attempt_at
    WHERE artist_portraits.webp IS NULL AND artist_portraits.next_attempt_at <= ?
    RETURNING subject_id`).bind(subject, claim, now + lease, now).first();
  if (!acquired) return;

  let result: Awaited<ReturnType<PortraitProcessor['render']>> = null;
  let cooldown = retryUnavailable;
  try {
    result = await processor.render(subject);
    if (result) {
      const header = atob(result.webp.slice(0, 16));
      if (result.webp.length > 43_692 || !/^UklGR[A-Za-z0-9+/]*={0,2}$/.test(result.webp) ||
          header.slice(8, 12) !== 'WEBP') throw new Error('Invalid portrait image');
    }
  } catch (error) {
    console.warn('Portrait generation failed', { subject, error: error instanceof Error ? error.name : 'UnknownError' });
    result = null;
    cooldown = retryLater;
  }
  // A timed-out worker cannot overwrite a newer claim.
  await db.prepare(`UPDATE artist_portraits SET webp = ?, credit = ?, claim = NULL, next_attempt_at = ?
    WHERE subject_id = ? AND claim = ?`)
    .bind(result?.webp ?? null, result ? JSON.stringify(result.credit) : null,
      Date.now() + cooldown, subject, claim).run();
}

async function resolve(
  db: SqlDatabase, processor: PortraitProcessor, artist: StageArtist,
) {
  const now = Date.now();
  const claim = crypto.randomUUID();
  const acquired = await db.prepare(`INSERT INTO stage_portrait_subjects (artist_id, claim, next_attempt_at)
    VALUES (?, ?, ?) ON CONFLICT (artist_id) DO UPDATE
    SET claim = excluded.claim, next_attempt_at = excluded.next_attempt_at
    WHERE stage_portrait_subjects.next_attempt_at <= ? AND (stage_portrait_subjects.is_band IS NULL
      OR (? IS NULL AND stage_portrait_subjects.spotify_id IS NULL))
    RETURNING subject_id AS subject`).bind(artist.id, claim, now + lease, now, artist.spotifyId ?? null)
    .first<Pick<Mapping, 'subject'>>();
  if (!acquired) return;

  let identity: Awaited<ReturnType<PortraitProcessor['resolve']>> = null;
  let cooldown = retryUnavailable;
  try {
    identity = await processor.resolve({ name: artist.name, spotifyId: artist.spotifyId ?? null, subject: acquired.subject });
    if (identity && !subjectPattern.test(identity.subject)) identity = null;
  } catch (error) {
    console.warn('Stage media lookup failed', { artistId: artist.id, error: error instanceof Error ? error.name : 'UnknownError' });
    cooldown = retryLater;
  }
  const spotifyId = identity?.spotifyId && spotifyIdPattern.test(identity.spotifyId) ? identity.spotifyId : null;
  const isBand = typeof identity?.isBand === 'boolean' ? Number(identity.isBand) : null;
  const saved = await db.prepare(`UPDATE stage_portrait_subjects SET
      subject_id = COALESCE(subject_id, ?), spotify_id = COALESCE(spotify_id, ?),
      is_band = COALESCE(?, is_band), claim = NULL, next_attempt_at = ?
    WHERE artist_id = ? AND claim = ? RETURNING subject_id AS subject, is_band AS isBand`)
    .bind(identity?.subject ?? null, spotifyId, isBand, Date.now() + cooldown, artist.id, claim)
    .first<Pick<Mapping, 'subject' | 'isBand'>>();
  if (saved?.subject && saved.isBand !== 1) await generate(db, processor, saved.subject);
}

function schedule(runtime: PortraitRuntime, job: Promise<void>) {
  runtime.waitUntil(job.catch(error => {
    console.error('Portrait job could not update its cache', error instanceof Error ? error.name : 'UnknownError');
  }));
}

export function warmStageMedia(db: SqlDatabase, artist: StageArtist, runtime?: PortraitRuntime) {
  if (runtime) schedule(runtime, resolve(db, runtime, artist));
}

export async function stagePortraitStatus(
  db: SqlDatabase, artist: StageArtist, runtime?: PortraitRuntime,
) {
  const mapping = await db.prepare(`SELECT subject_id AS subject, spotify_id AS spotifyId, is_band AS isBand, claim,
      next_attempt_at AS nextAttempt
    FROM stage_portrait_subjects WHERE artist_id = ?`).bind(artist.id).first<Mapping>();
  const now = Date.now();
  const spotifyId = artist.spotifyId ?? mapping?.spotifyId;
  const media = spotifyId ? { spotifyId } : {};
  const needsLookup = mapping?.isBand == null || !spotifyId;
  const startLookup = runtime && needsLookup && (!mapping || mapping.nextAttempt <= now);
  const resolving = runtime && needsLookup && (startLookup || mapping?.claim);
  if (startLookup) warmStageMedia(db, artist, runtime);
  const details = resolving ? { ...media, resolving: true as const } : media;
  if (mapping?.isBand === 1) return { status: 'unavailable', ...details, isBand: true };
  if (mapping?.subject) {
    const subject = mapping.subject;
    const photo = await db.prepare(`SELECT p.claim, p.next_attempt_at AS nextAttempt,
        COALESCE(r.credit, p.credit) AS credit, COALESCE(r.revision, 1) AS revision
      FROM artist_portraits p LEFT JOIN artist_portrait_revisions r ON p.subject_id = r.subject_id
      WHERE p.subject_id = ? ORDER BY r.revision DESC LIMIT 1`).bind(subject).first<Portrait>();
    if (photo?.credit) {
      return {
        status: 'ready' as const,
        portrait: { ...JSON.parse(photo.credit) as PortraitCredit, url: `/api/portraits/${subject}/v${photo.revision}.webp` },
        ...details,
      };
    }
    if (photo && photo.nextAttempt > now) {
      return { status: photo.claim && runtime ? 'pending' : 'unavailable', ...details };
    }
    if (runtime) {
      if (!resolving) schedule(runtime, generate(db, runtime, subject));
      return { status: 'pending', ...details };
    }
  }
  return { status: resolving ? 'pending' : 'unavailable', ...media };
}

export async function portraitImage(db: SqlDatabase, subject: string, revision: number) {
  if (!subjectPattern.test(subject)) return null;
  const image = revision === 1
    ? db.prepare('SELECT webp FROM artist_portraits WHERE subject_id = ? AND webp IS NOT NULL').bind(subject)
    : db.prepare('SELECT webp FROM artist_portrait_revisions WHERE subject_id = ? AND revision = ?').bind(subject, revision);
  const row = await image.first<{ webp: string }>();
  if (!row) return null;
  const raw = atob(row.webp);
  const bytes = Uint8Array.from(raw, char => char.charCodeAt(0));
  return new Response(bytes, {
    headers: {
      'content-type': 'image/webp',
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    },
  });
}
