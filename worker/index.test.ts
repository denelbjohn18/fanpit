/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createClient } from '@libsql/client';
import { handleApiRequest, stageMetadata } from './handler.ts';
import { tursoDatabase } from './turso.ts';

interface Result {
  name?: string | null;
  artists?: Array<{ id: string; name: string; count: number }>;
  entries?: Array<{ id: string; name: string; avatarIndex: number }>;
  entry?: {
    id: string;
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
  await client.executeMultiple(`BEGIN IMMEDIATE;\n${first}\n${second}\nCOMMIT;`);
  return { client, db: tursoDatabase(client) };
}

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
    const correction = await post('/api/entries', { ...body, name: 'Changed Alias', artistId: first.artistId, artistName, rank: 21 }, cookie);
    assert.equal(correction.status, 200);
    const corrected = (await correction.json<Result>()).entry;
    assert.equal(corrected?.id, first.id);
    assert.equal(corrected?.createdAt, first.createdAt);
    assert.equal(corrected?.rank, 21);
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
