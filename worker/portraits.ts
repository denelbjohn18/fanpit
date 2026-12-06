import type { SqlDatabase } from './database.ts';
import type { PortraitCredit } from '../src/types.ts';

export interface PortraitProcessor {
  resolve(artist: { name: string; spotifyId: string | null }): Promise<string | null>;
  render(subject: string): Promise<{ webp: string; credit: PortraitCredit } | null>;
}

export interface PortraitRuntime extends PortraitProcessor {
  waitUntil(promise: Promise<void>): void;
}

const subjectPattern = /^Q[1-9]\d{0,14}$/;
const lease = 120_000;
const retryLater = 60 * 60 * 1000;
const retryUnavailable = 7 * 24 * retryLater;

type Job = { claim: string | null; nextAttempt: number };
type Mapping = Job & { subject: string | null };
type Portrait = Job & { credit: string | null };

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
  } catch {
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
  db: SqlDatabase, processor: PortraitProcessor, artist: { id: string; name: string; spotifyId?: string | null },
) {
  const now = Date.now();
  const claim = crypto.randomUUID();
  const acquired = await db.prepare(`INSERT INTO stage_portrait_subjects (artist_id, claim, next_attempt_at)
    VALUES (?, ?, ?) ON CONFLICT (artist_id) DO UPDATE
    SET claim = excluded.claim, next_attempt_at = excluded.next_attempt_at
    WHERE stage_portrait_subjects.subject_id IS NULL AND stage_portrait_subjects.next_attempt_at <= ?
    RETURNING artist_id`).bind(artist.id, claim, now + lease, now).first();
  if (!acquired) return;

  let subject: string | null = null;
  let cooldown = retryUnavailable;
  try {
    subject = await processor.resolve({ name: artist.name, spotifyId: artist.spotifyId ?? null });
    if (subject && !subjectPattern.test(subject)) subject = null;
  } catch {
    cooldown = retryLater;
  }
  const saved = await db.prepare(`UPDATE stage_portrait_subjects SET subject_id = ?, claim = NULL, next_attempt_at = ?
    WHERE artist_id = ? AND claim = ? RETURNING artist_id`)
    .bind(subject, Date.now() + cooldown, artist.id, claim).first();
  if (saved && subject) await generate(db, processor, subject);
}

function schedule(runtime: PortraitRuntime, job: Promise<void>) {
  runtime.waitUntil(job.catch(error => {
    console.error('Portrait job could not update its cache', error instanceof Error ? error.name : 'UnknownError');
  }));
}

export async function stagePortraitStatus(
  db: SqlDatabase, artist: { id: string; name: string; spotifyId?: string | null }, runtime?: PortraitRuntime,
) {
  const mapping = await db.prepare(`SELECT subject_id AS subject, claim, next_attempt_at AS nextAttempt
    FROM stage_portrait_subjects WHERE artist_id = ?`).bind(artist.id).first<Mapping>();
  const now = Date.now();
  if (mapping?.subject) {
    const subject = mapping.subject;
    const photo = await db.prepare(`SELECT claim, next_attempt_at AS nextAttempt, credit
      FROM artist_portraits WHERE subject_id = ?`).bind(subject).first<Portrait>();
    if (photo?.credit) {
      return {
        status: 'ready' as const,
        portrait: { ...JSON.parse(photo.credit) as PortraitCredit, url: `/api/portraits/${subject}/v1.webp` },
      };
    }
    if (photo && photo.nextAttempt > now) {
      return { status: photo.claim && runtime ? 'pending' : 'unavailable' };
    }
    if (runtime) {
      schedule(runtime, generate(db, runtime, subject));
      return { status: 'pending' };
    }
  } else if (runtime) {
    if (!mapping || mapping.nextAttempt <= now) {
      schedule(runtime, resolve(db, runtime, artist));
      return { status: 'pending' };
    }
    if (mapping.claim) return { status: 'pending' };
  }
  return { status: 'unavailable' };
}

export async function portraitImage(db: SqlDatabase, subject: string) {
  if (!subjectPattern.test(subject)) return null;
  const row = await db.prepare('SELECT webp FROM artist_portraits WHERE subject_id = ? AND webp IS NOT NULL')
    .bind(subject).first<{ webp: string }>();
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
