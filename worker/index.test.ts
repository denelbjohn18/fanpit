/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createClient } from '@libsql/client';
import { handleApiRequest, stageMetadata } from './handler.ts';
import { tursoDatabase } from './turso.ts';

interface Result {
  name?: string | null;
  artists?: Array<{ id: string; name: string }>;
  entries?: Array<{ id: string; name: string; avatarIndex: number }>;
  entry?: { id: string; artistId: string; rank: number; createdAt: string; avatarIndex: number };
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
    const origin = 'https://fan-roll-call.example';
    const me = await handleApiRequest(new Request(`${origin}/api/me`), db);
    assert.equal(me.headers.get('set-cookie'), null);
    const post = (path: string, body: unknown, session?: string) => handleApiRequest(new Request(`${origin}/api/roll-call`, {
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
    assert.match(metadata ?? '', /Björk &amp; &lt;Friends&gt;/u);
    assert.match(metadata ?? '', /https:\/\/fan-roll-call\.example\/share\.png/u);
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
    const post = (session?: string) => handleApiRequest(new Request('https://fan-roll-call.example/api/entries', {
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
