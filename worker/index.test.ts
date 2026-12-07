/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createClient } from '@libsql/client';
import { handleApiRequest, stageMetadata } from './handler.ts';
import type { PortraitRuntime } from './portraits.ts';
import { tursoDatabase } from './turso.ts';

interface Result {
  name?: string | null;
  nameLocked?: true;
  artist?: { id: string; name: string; count: number; spotifyId?: string };
  artists?: Array<{ id: string; name: string; count: number }>;
  entries?: Array<{ id: string; name: string; avatarIndex: number }>;
  entry?: {
    id: string;
    name: string;
    artistId: string;
    artistName: string;
    percentile: number | null;
    rank: number | null;
    createdAt: string;
    avatarIndex: number;
  };
}

async function testDatabase() {
  const client = createClient({ url: 'file::memory:' });
  const first = await readFile(new URL('../migrations/0001_initial.sql', import.meta.url), 'utf8');
  const second = await readFile(new URL('../migrations/0002_write_rate_limits.sql', import.meta.url), 'utf8');
  const third = await readFile(new URL('../migrations/0003_artist_portraits.sql', import.meta.url), 'utf8');
  const fourth = await readFile(new URL('../migrations/0004_stage_media.sql', import.meta.url), 'utf8');
  const fifth = await readFile(new URL('../migrations/0005_portrait_revisions.sql', import.meta.url), 'utf8');
  const sixth = await readFile(new URL('../migrations/0006_stage_bands.sql', import.meta.url), 'utf8');
  const profiles = await readFile(new URL('../migrations/0007_fan_profiles.sql', import.meta.url), 'utf8');
  await client.executeMultiple(`BEGIN IMMEDIATE;\n${first}\n${second}\n${third}\n${fourth}\n${fifth}\n${sixth}\n${profiles}\nCOMMIT;`);
  return { client, db: tursoDatabase(client) };
}

test('concurrent visits and stage aliases share one background cutout', { timeout: 5000 }, async () => {
  const { client, db } = await testDatabase();
  const jobs: Promise<void>[] = [];
  let finish: () => void = () => {};
  let rendering: () => void = () => {};
  const waitToFinish = new Promise<void>(resolve => { finish = resolve; });
  const started = new Promise<void>(resolve => { rendering = resolve; });
  let resolutions = 0;
  let renders = 0;
  const webp = 'UklGRkAAAABXRUJQVlA4WAoAAAAQAAAAAAAAAAAAQUxQSAIAAAAAAFZQOCAYAAAAMAEAnQEqAQABAAFAJiWkAANwAP79NmgA';
  const credit = {
    author: 'Photographer', title: 'Artist', license: 'CC BY 2.0',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Artist.jpg', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
  };
  const runtime: PortraitRuntime = {
    waitUntil: job => { jobs.push(job); },
    resolve: async () => { resolutions++; return { subject: 'Q23215', spotifyId: null, isBand: false }; },
    render: async () => {
      renders++;
      rendering();
      await waitToFinish;
      return { webp, credit };
    },
  };
  try {
    const origin = 'https://fanpit.example';
    const add = async (artistName: string) => {
      const response = await handleApiRequest(new Request(origin + '/api/entries', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ artistName, name: 'Mira', year: 2026, percentile: 0.5, rank: 10 }),
      }), db);
      const { entry } = await response.json<Result>();
      assert.ok(entry);
      return entry.artistId;
    };
    const [first, alias] = await Promise.all([add('Adele'), add('Adele Laurie Blue Adkins')]);
    assert.notEqual(first, alias);
    const get = (path: string) => handleApiRequest(new Request(origin + path), db, undefined, null, runtime);
    const portrait = async (id: string) => (await get(`/api/stage/${id}/portrait`)).json();
    const initial = await Promise.all([portrait(first), portrait(first), portrait(alias)]);
    assert.deepEqual(initial, Array(3).fill({ status: 'pending' }));
    await started;
    assert.equal((await get(`/api/stage/${first}/2026`)).status, 200);
    assert.deepEqual(await portrait(first), { status: 'pending' });
    finish();
    await Promise.all(jobs);
    const data = { status: 'ready', portrait: { ...credit, url: '/api/portraits/Q23215/v1.webp' } };
    assert.deepEqual(await portrait(first), data);
    assert.deepEqual(await portrait(alias), data);
    assert.equal(resolutions, 2);
    assert.equal(renders, 1);
    const image = await get(data.portrait.url);
    assert.equal(image.headers.get('content-type'), 'image/webp');
    assert.match(image.headers.get('cache-control') ?? '', /immutable/);
    assert.equal(Buffer.from(await image.arrayBuffer()).toString('base64'), webp);

    const revisedImage = Buffer.concat([Buffer.from(webp, 'base64'), Buffer.from([1])]);
    const revisedCredit = { ...credit, title: 'Alternate portrait' };
    await client.execute({
      sql: `INSERT INTO artist_portrait_revisions (subject_id, revision, webp, credit) VALUES ('Q23215', 2, ?, ?)`,
      args: [revisedImage.toString('base64'), JSON.stringify(revisedCredit)],
    });
    const reissued = await portrait(first);
    const nextUrl = '/api/portraits/Q23215/v2.webp';
    assert.deepEqual(reissued, { ...data, portrait: { ...revisedCredit, url: nextUrl } });
    assert.equal(Buffer.from(await (await get(data.portrait.url)).arrayBuffer()).toString('base64'), webp);
    assert.deepEqual(Buffer.from(await (await get(nextUrl)).arrayBuffer()), revisedImage);
  } finally {
    finish();
    await Promise.all(jobs);
    client.close();
  }
});

test('a missing source and a failed cutout are not retried on every visit', async () => {
  const { client, db } = await testDatabase();
  try {
    const origin = 'https://fanpit.example';
    const add = async (artistName: string) => {
      const response = await handleApiRequest(new Request(origin + '/api/entries', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ artistName, name: 'Mira', year: 2026, percentile: 0.5, rank: 10 }),
      }), db);
      const { entry } = await response.json<Result>();
      assert.ok(entry);
      return entry.artistId;
    };
    const missingId = await add('Ambiguous Artist');
    const failureId = await add('Failed Artist');
    const jobs: Promise<void>[] = [];
    let calls = 0;
    const runtime: PortraitRuntime = {
      waitUntil: job => { jobs.push(job); },
      resolve: async ({ name }) => {
        calls++;
        return name === 'Failed Artist' ? { subject: 'Q12345', spotifyId: null, isBand: false } : null;
      },
      render: async () => { calls++; throw new Error('Temporarily offline'); },
    };
    const status = async (id: string) => (await handleApiRequest(
      new Request(origin + '/api/stage/' + id + '/portrait'), db, undefined, null, runtime,
    )).json();
    for (const id of [missingId, failureId]) {
      assert.deepEqual(await status(id), { status: 'pending' });
      await Promise.all(jobs);
      assert.deepEqual(await status(id), { status: 'unavailable' });
      assert.deepEqual(await status(id), { status: 'unavailable' });
    }
    assert.equal(calls, 3);
  } finally {
    client.close();
  }
});

test('publishing queues shared media and reuses a stage when the inferred Spotify link is supplied later', async () => {
  const { client, db } = await testDatabase();
  const jobs: Promise<void>[] = [];
  const spotifyId = '4Z8W4fKeB5YxbusRsdQVPb';
  let renders = 0;
  let lookups = 0;
  let finishReclassification = () => {};
  const reclassifying = new Promise<void>(resolve => { finishReclassification = resolve; });
  const runtime: PortraitRuntime = {
    waitUntil: job => { jobs.push(job); },
    resolve: async (artist) => {
      const subject = lookups++ === 0 ? null : 'Q44190';
      assert.deepEqual(artist, { name: 'Radiohead', spotifyId: null, subject });
      if (subject) await reclassifying;
      return { subject: 'Q44190', spotifyId, isBand: true };
    },
    render: async () => { renders++; return null; },
  };
  const origin = 'https://fanpit.example';
  const add = (artistUrl?: string) => handleApiRequest(new Request(origin + '/api/entries', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ artistName: 'Radiohead', name: 'Mira', year: 2026, percentile: 0.5, rank: 10, artistUrl }),
  }), db, undefined, null, runtime);
  try {
    const published = await add();
    assert.equal(published.status, 200);
    const { entry } = await published.json<Result>();
    assert.ok(entry);
    assert.equal(jobs.length, 1);
    await Promise.all(jobs);

    const get = (suffix: string) => handleApiRequest(new Request(`${origin}/api/stage/${entry.artistId}/${suffix}`), db);
    const stage = await (await get('2026')).json<Result>();
    assert.deepEqual(stage.artist, {
      id: entry.artistId, name: 'Radiohead', count: 1, spotifyId,
    });
    assert.deepEqual(await (await get('portrait')).json(), { status: 'unavailable', spotifyId, isBand: true });
    await client.execute({
      sql: 'UPDATE stage_portrait_subjects SET is_band = NULL, next_attempt_at = 0 WHERE artist_id = ?',
      args: [entry.artistId],
    });
    const getLivePortrait = () => handleApiRequest(new Request(`${origin}/api/stage/${entry.artistId}/portrait`), db, undefined, null, runtime);
    const pending = await getLivePortrait();
    assert.deepEqual(await pending.json(), { status: 'pending', spotifyId, resolving: true });
    assert.deepEqual(await (await getLivePortrait()).json(), { status: 'pending', spotifyId, resolving: true });
    assert.equal(jobs.length, 2);
    finishReclassification();
    await Promise.all(jobs);
    assert.deepEqual(await (await get('portrait')).json(), { status: 'unavailable', spotifyId, isBand: true });
    assert.equal(lookups, 2);
    assert.equal(renders, 0);
    const linked = await add(`https://open.spotify.com/artist/${spotifyId}`);
    assert.equal((await linked.json<Result>()).entry?.artistId, entry.artistId);
  } finally {
    finishReclassification();
    await Promise.all(jobs);
    client.close();
  }
});

test('an anonymous browser can correct a claim at its five-stage limit', async () => {
  const { client, db } = await testDatabase();
  try {
    const origin = 'https://fanpit.example';
    const me = await handleApiRequest(new Request(`${origin}/api/me`), db);
    assert.equal(me.headers.get('set-cookie'), null);
    const post = (path: string, body: unknown, session?: string) => handleApiRequest(new Request(`${origin}/api/fanpit`, {
      method: 'POST', headers: { 'content-type': 'application/json', ...(session ? { cookie: session } : {}) }, body: JSON.stringify(body),
    }), db, path);

    const body = { name: 'Élodie', year: 2026, percentile: 0.005, rank: 32 };
    const artistName = 'Björk & <Friends>';
    const original = await post('/api/entries', { ...body, artistName });
    assert.equal(original.status, 200);
    const cookie = original.headers.get('set-cookie')?.split(';', 1)[0];
    assert.ok(cookie);
    const first = (await original.json<Result>()).entry;
    assert.ok(first);
    assert.ok(Number.isInteger(first.avatarIndex) && first.avatarIndex >= 0 && first.avatarIndex < 8);

    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => post('/api/entries', {
      ...body, artistName: `Artist ${i}`,
    }, cookie)));
    assert.equal(results.filter((result) => result.status === 200).length, 4);
    assert.equal(results.filter((result) => result.status === 409).length, 2);
    for (const result of results.filter((response) => response.ok)) {
      assert.equal((await result.json<Result>()).entry?.avatarIndex, first.avatarIndex);
    }

    const before = await handleApiRequest(new Request(`${origin}/api/me`, { headers: { cookie } }), db);
    const order = (await before.json<Result>()).entries?.map((entry) => entry.id);
    const correction = await post('/api/entries', {
      ...body, name: 'Changed Alias', artistId: first.artistId, artistName, rank: 21, percentile: null, preserveMissingStats: true,
    }, cookie);
    assert.equal(correction.status, 200);
    const corrected = (await correction.json<Result>()).entry;
    assert.equal(corrected?.id, first.id);
    assert.equal(corrected?.createdAt, first.createdAt);
    assert.equal(corrected?.rank, 21);
    assert.equal(corrected?.percentile, body.percentile);
    assert.equal(corrected?.avatarIndex, first.avatarIndex);
    const after = await handleApiRequest(new Request(`${origin}/api/me`, { headers: { cookie } }), db);
    const festival = await after.json<Result>();
    assert.equal(festival.name, 'Changed Alias');
    assert.deepEqual(festival.entries?.map((entry) => entry.id), order);
    assert.deepEqual([...new Set(festival.entries?.map((entry) => entry.avatarIndex))], [first.avatarIndex]);

    const stageUrl = `${origin}/api/stage/${first.artistId}/2026?pins=${first.id}`;
    const publicStage = await handleApiRequest(new Request(stageUrl), db);
    const publicFan = (await publicStage.json<Result>()).entries?.find((entry) => entry.id === first.id);
    assert.ok(publicFan);
    assert.equal(publicFan.avatarIndex, first.avatarIndex);
    assert.equal(Object.hasOwn(publicFan, 'owner_hash') || Object.hasOwn(publicFan, 'ownerHash'), false);

    const metadata = await stageMetadata(new URL(origin), db, first.artistId);
    assert.match(metadata ?? '', /<title>Björk &amp; &lt;Friends&gt; Stage \| fanPit<\/title>/u);
    assert.match(metadata ?? '', /https:\/\/fanpit\.example\/share\.png/u);
    const legacyMetadata = await stageMetadata(new URL('https://fan-roll-call.vercel.app'), db, first.artistId);
    assert.match(legacyMetadata ?? '', /https:\/\/fanpit-festival\.vercel\.app\/share\.png/u);
    const report = `/api/entries/${first.id}/report`;
    assert.equal((await post(report, { reason: 'Other' }, cookie)).status, 400);
    const strangerReport = await post(report, { reason: 'Other' });
    assert.equal(strangerReport.status, 200);
    const strangerCookie = strangerReport.headers.get('set-cookie')?.split(';', 1)[0];
    assert.ok(strangerCookie);
    assert.equal((await post(report, { reason: 'Other' }, strangerCookie)).status, 200);
    await client.execute({ sql: 'UPDATE entries SET hidden_at = ? WHERE id = ?', args: ['test', first.id] });
    const stage = await handleApiRequest(new Request(stageUrl), db);
    const hiddenStage = await stage.json<{ entries: unknown[]; highlighted: unknown[] }>();
    assert.deepEqual(hiddenStage.entries, []);
    assert.deepEqual(hiddenStage.highlighted, []);
  } finally {
    client.close();
  }
});

test('only the card owner can move a misread card to the right stage', async () => {
  const { client, db } = await testDatabase();
  try {
    const origin = 'https://fanpit.example';
    const get = (path: string, cookie?: string) => handleApiRequest(new Request(origin + path, {
      headers: cookie ? { cookie } : undefined,
    }), db);
    const write = (method: 'POST' | 'PATCH', path: string, body: unknown, cookie?: string, requestOrigin = origin) =>
      handleApiRequest(new Request(origin + path, {
        method, headers: { 'content-type': 'application/json', origin: requestOrigin, ...(cookie ? { cookie } : {}) },
        body: JSON.stringify(body),
      }), db);
    const misread = { name: 'QA fan', year: 2026, artistName: 'oll 56+', percentile: 0.6, rank: null };
    const original = await write('POST', '/api/entries', misread);
    assert.equal(original.status, 200);
    const cookie = original.headers.get('set-cookie')?.split(';', 1)[0];
    const source = (await original.json<Result>()).entry;
    assert.ok(cookie && source);
    assert.equal(source.rank, null);

    const alreadyJoined = await write('POST', '/api/entries', { ...misread, artistName: 'Already Joined', rank: 55 }, cookie);
    const existing = (await alreadyJoined.json<Result>()).entry;
    assert.ok(existing);

    const anotherOwner = await write('POST', '/api/entries', { ...misread, artistName: 'Another Artist' });
    const strangerCookie = anotherOwner.headers.get('set-cookie')?.split(';', 1)[0];
    assert.ok(strangerCookie);
    const path = `/api/entries/${source.id}`;
    const corrected = { ...misread, artistName: 'Future', rank: 1_260_919 };
    assert.equal((await write('PATCH', path, corrected)).status, 404);
    assert.equal((await write('PATCH', path, corrected, strangerCookie)).status, 404);
    assert.equal((await write('PATCH', path, corrected, cookie, 'https://elsewhere.example')).status, 403);

    const move = await write('PATCH', path, corrected, cookie);
    assert.equal(move.status, 200);
    const moved = (await move.json<Result>()).entry;
    assert.ok(moved);
    assert.equal(moved.id, source.id);
    assert.equal(moved.createdAt, source.createdAt);
    assert.equal(moved.avatarIndex, source.avatarIndex);
    assert.notEqual(moved.artistId, source.artistId);
    assert.equal(moved.artistName, 'Future');
    assert.equal(moved.rank, 1_260_919);
    assert.equal(moved.percentile, 0.6);

    const empty = await get(`/api/stage/${source.artistId}/2026?pins=${source.id}`);
    assert.deepEqual(await empty.json(), {
      artist: { id: source.artistId, name: misread.artistName, count: 0 }, entries: [], highlighted: [], nextCursor: null,
    });
    const artists = (await (await get('/api/artists')).json<Result>()).artists;
    assert.ok(artists);
    assert.ok(artists.some(artist => artist.id === moved.artistId && artist.count === 1));
    assert.ok(!artists.some(artist => artist.id === source.artistId));

    const before = (await (await get('/api/me', cookie)).json<Result>()).entries;
    assert.deepEqual(before?.map(entry => entry.id).sort(), [moved.id, existing.id].sort());
    const duplicate = await write('PATCH', path, { ...corrected, artistId: existing.artistId, artistName: 'Already Joined', rank: 1 }, cookie);
    assert.equal(duplicate.status, 409);
    assert.deepEqual((await (await get('/api/me', cookie)).json<Result>()).entries, before);
  } finally {
    client.close();
  }
});

test('a Settings display name updates existing cards and becomes the name for future cards', async () => {
  const { client, db } = await testDatabase();
  try {
    const origin = 'https://fanpit.example';
    const send = (path: string, method: string, body?: unknown, cookie?: string, from = origin) => handleApiRequest(
      new Request(origin + path, {
        method,
        headers: { origin: from, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      }), db,
    );
    const rename = (name: string, cookie?: string, from?: string) => send('/api/me', 'PATCH', { name }, cookie, from);
    const claim = { name: 'Old alias', artistName: 'First Artist', year: 2026, percentile: 2, rank: null };
    const first = await send('/api/entries', 'POST', claim);
    const legacyCookie = first.headers.get('set-cookie')?.split(';', 1)[0];
    const { entry } = await first.json<Result>();
    assert.ok(legacyCookie && entry);
    assert.equal((await rename('An alias', legacyCookie, 'https://elsewhere.example')).status, 403);
    assert.equal((await rename(' ')).status, 400);
    assert.equal((await rename('🎵'.repeat(37))).status, 400);

    const hidden = (await (await send('/api/entries', 'POST', { ...claim, artistName: 'Hidden Artist' }, legacyCookie)).json<Result>()).entry;
    assert.ok(hidden);
    await client.execute({ sql: "UPDATE entries SET hidden_at = 'hidden' WHERE id = ?", args: [hidden.id] });
    const saved = await rename('  E\u0301lodie    Fan  ', legacyCookie);
    assert.equal(saved.status, 200);
    const profile = await saved.json<Result>();
    assert.equal(profile.name, 'Élodie Fan');
    assert.equal(profile.nameLocked, true);
    assert.deepEqual(profile.entries?.map(card => [card.id, card.name]), [[entry.id, 'Élodie Fan']]);
    assert.equal((await client.execute({ sql: 'SELECT name FROM entries WHERE id = ?', args: [hidden.id] })).rows[0].name, 'Élodie Fan');
    const stage = await send(`/api/stage/${entry.artistId}/2026`, 'GET');
    assert.equal((await stage.json<Result>()).entries?.[0].name, 'Élodie Fan');

    const edited = await send(`/api/entries/${entry.id}`, 'PATCH', { ...claim, rank: 42 }, legacyCookie);
    assert.equal((await edited.json<Result>()).entry?.name, 'Élodie Fan');
    const future = await send('/api/entries', 'POST', { ...claim, artistName: 'Future Artist' }, legacyCookie);
    assert.equal((await future.json<Result>()).entry?.name, 'Élodie Fan');

    const empty = await rename('New Fan');
    const newCookie = empty.headers.get('set-cookie')?.split(';', 1)[0];
    assert.ok(newCookie && newCookie !== legacyCookie);
    assert.deepEqual(await empty.json(), { name: 'New Fan', entries: [], nameLocked: true });
    assert.deepEqual(await (await send('/api/me', 'GET', undefined, newCookie)).json(), {
      name: 'New Fan', entries: [], nameLocked: true,
    });
    const newCard = await send('/api/entries', 'POST', claim, newCookie);
    const newEntry = (await newCard.json<Result>()).entry;
    assert.equal(newEntry?.name, 'New Fan');
    assert.equal((await send(`/api/entries/${newEntry?.id}`, 'DELETE', undefined, newCookie)).status, 200);
    assert.deepEqual(await (await send('/api/me', 'GET', undefined, newCookie)).json(), {
      name: 'New Fan', entries: [], nameLocked: true,
    });
  } finally {
    client.close();
  }
});

test('deleting browser data removes the saved name, cards and reports and prevents pending writes from restoring them', { timeout: 5000 }, async () => {
  const { client, db } = await testDatabase();
  try {
    const origin = 'https://fanpit.example';
    const send = (path: string, init?: RequestInit) => handleApiRequest(new Request(origin + path, init), db);
    const post = (path: string, body: unknown, cookie?: string) => send(path, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });
    const publish = async (name: string, artistName: string, cookie?: string) => {
      const response = await post('/api/entries', { name, artistName, year: 2026, percentile: 2, rank: null }, cookie);
      assert.equal(response.status, 200);
      const sessionCookie = cookie ?? response.headers.get('set-cookie')?.split(';', 1)[0];
      const { entry } = await response.json<Result>();
      assert.ok(sessionCookie && entry);
      return { entry, cookie: sessionCookie };
    };

    const fan = await publish('First Fan', 'Shared Artist');
    const hidden = await publish('First Fan', 'Another Artist', fan.cookie);
    const other = await publish('Second Fan', 'Shared Artist');
    const reportOn = (entry: { id: string }, reason: string, cookie?: string) =>
      post(`/api/entries/${entry.id}/report`, { reason }, cookie);
    assert.equal((await reportOn(other.entry, 'First fan report', fan.cookie)).status, 200);
    assert.equal((await reportOn(hidden.entry, 'Report on hidden card', other.cookie)).status, 200);
    assert.equal((await reportOn(other.entry, 'Unrelated report')).status, 200);
    await client.execute({ sql: 'UPDATE entries SET hidden_at = ? WHERE id = ?', args: ['hidden', hidden.entry.id] });

    const remove = (cookie?: string, from = origin) => send('/api/me', {
      method: 'DELETE', headers: { origin: from, ...(cookie ? { cookie } : {}) },
    });
    assert.equal((await remove(fan.cookie, 'https://elsewhere.example')).status, 403);
    const savedProfile = await send('/api/me', {
      method: 'PATCH', headers: { origin, cookie: fan.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Fan to Delete' }),
    });
    assert.equal(savedProfile.status, 200);
    const before = await send('/api/me', { headers: { cookie: fan.cookie } });
    assert.deepEqual((await before.json<Result>()).entries?.map(entry => entry.id), [fan.entry.id]);

    const pauseWrite = (path: string, body: unknown, method = 'POST') => {
      let bodyRead!: () => void;
      let stream!: ReadableStreamDefaultController<Uint8Array>;
      const reading = new Promise<void>(resolve => { bodyRead = resolve; });
      const request = {
        method, duplex: 'half', headers: { origin, 'content-type': 'application/json', cookie: fan.cookie },
        body: new ReadableStream<Uint8Array>({ pull(controller) { stream = controller; bodyRead(); } }, { highWaterMark: 0 }),
      } satisfies RequestInit & { duplex: 'half' };
      return {
        reading,
        response: send(path, request),
        resume() {
          stream.enqueue(new TextEncoder().encode(JSON.stringify(body)));
          stream.close();
        },
      };
    };
    const pendingCard = pauseWrite('/api/entries', { name: 'First Fan', artistName: 'Shared Artist', year: 2026, percentile: 1, rank: null });
    const pendingReport = pauseWrite(`/api/entries/${other.entry.id}/report`, { reason: 'Report from pending request' });
    const pendingRename = pauseWrite('/api/me', { name: 'Pending Name' }, 'PATCH');
    const pendingWrites = [pendingCard, pendingReport, pendingRename];
    await Promise.all(pendingWrites.map(pending => pending.reading));

    // The application removes dependent reports even if the connection does not enforce foreign keys.
    await client.execute('PRAGMA foreign_keys = OFF');
    const response = await remove(fan.cookie);
    pendingWrites.forEach(pending => pending.resume());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(response.headers.get('set-cookie'), 'roll_call_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure');
    for (const pending of await Promise.all(pendingWrites.map(write => write.response))) {
      assert.equal(pending.status, 409);
      assert.match((await pending.json<{ error: string }>()).error, /data was deleted/u);
      assert.equal(pending.headers.get('set-cookie'), null);
    }
    const after = await send('/api/me', { headers: { cookie: fan.cookie } });
    assert.deepEqual(await after.json(), { name: null, entries: [] });
    assert.equal((await remove(fan.cookie)).status, 200);
    assert.equal((await remove()).status, 200);

    const entries = await client.execute('SELECT id FROM entries');
    assert.deepEqual(entries.rows.map(row => row.id), [other.entry.id]);
    const reports = await client.execute('SELECT reason FROM reports');
    assert.deepEqual(reports.rows.map(row => row.reason), ['Unrelated report']);
    const artists = await client.execute('SELECT name FROM artists ORDER BY name');
    assert.deepEqual(artists.rows.map(row => row.name), ['Another Artist', 'Shared Artist']);
    const fresh = await publish('Fresh Fan', 'Shared Artist');
    assert.notEqual(fresh.cookie, fan.cookie);
  } finally {
    client.close();
  }
});

test('rate limits concurrent writes without retaining a raw address', async (context) => {
  const now = 1_800_500_005_001;
  context.mock.method(Date, 'now', () => now);
  const { client, db } = await testDatabase();
  try {
    await client.execute({
      sql: 'INSERT INTO write_rate_limits VALUES (?, 1, ?)',
      args: ['expired-test-bucket', now - 1],
    });
    const address = '203.0.113.9';
    const body = { name: 'QA fan', artistName: 'QA rate test', year: 2026, percentile: 0.005, rank: 32 };
    const post = (session?: string) => handleApiRequest(new Request('https://fanpit.example/api/entries', {
      method: 'POST', headers: { 'content-type': 'application/json', ...(session ? { cookie: session } : {}) }, body: JSON.stringify(body),
    }), db, undefined, address);
    const first = await post();
    assert.equal(first.status, 200);
    const cookie = first.headers.get('set-cookie')?.split(';', 1)[0];
    assert.ok(cookie);
    const results = await Promise.all(Array.from({ length: 30 }, () => post(cookie)));
    assert.equal(results.filter((result) => result.status === 200).length, 24);
    const limited = results.filter((result) => result.status === 429);
    assert.equal(limited.length, 6);
    assert.ok(limited.every((result) => Number(result.headers.get('retry-after')) > 0));
    const { rows } = await client.execute('SELECT bucket, hits FROM write_rate_limits ORDER BY hits');
    assert.deepEqual(rows.map((row) => row.hits), [24, 25]);
    assert.ok(rows.every((row) => /^[a-f0-9]{64}$/.test(String(row.bucket))));
  } finally {
    client.close();
  }
});

test('feedback is validated, unavailable without a sender, and throttled independently', async () => {
  const { client, db } = await testDatabase();
  const origin = 'https://fanpit.example';
  const submissionId = '6f01bea6-02c4-41b4-bf69-de43feb14d94';
  const deliveries: Array<{ message: string; submissionId: string }> = [];
  const send = async (submission: (typeof deliveries)[number]) => { deliveries.push(submission); };
  const makeRequest = (message: string, headers = {}) => new Request(`${origin}/api/feedback`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, ...headers },
    body: JSON.stringify({ message, submissionId }),
  });
  try {
    const address = '203.0.113.17';
    const submit = (message: string, headers = {}) =>
      handleApiRequest(makeRequest(message, headers), db, undefined, address, undefined, send);
    assert.equal((await submit('Hello', { origin: 'https://other.example' })).status, 403);
    assert.equal((await submit('  ')).status, 400);
    assert.equal((await submit('x'.repeat(901))).status, 400);
    assert.equal((await handleApiRequest(makeRequest('Hello'), db, undefined, address)).status, 503);
    for (let index = 0; index < 5; index++) {
      const result = await submit('  My first line\r\nMy second line  ');
      assert.equal(result.status, 200);
      assert.deepEqual(await result.json(), { ok: true });
    }
    const limited = await submit('Hello again');
    assert.equal(limited.status, 429);
    assert.ok(limited.headers.get('retry-after'));
    assert.deepEqual(deliveries, Array(5).fill({ message: 'My first line\nMy second line', submissionId }));
  } finally {
    client.close();
  }
});
