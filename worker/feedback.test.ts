/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFeedbackSender } from './feedback.ts';

test('Resend receives a plain-text message and the same key for a retry', async (context) => {
  const requests: Request[] = [];
  context.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(new Request(url, init));
    return new Response(null, { status: requests.length === 1 ? 503 : 200 });
  });
  const send = createFeedbackSender('test-resend-key');
  assert.ok(send);
  const submission = { message: 'First line\nSecond line', submissionId: '6f01bea6-02c4-41b4-bf69-de43feb14d94' };
  await assert.rejects(send(submission), /Resend did not accept/);
  await send(submission);
  assert.equal(requests.length, 2);
  for (const request of requests) {
    assert.equal(request.url, 'https://api.resend.com/emails');
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.get('authorization'), 'Bearer test-resend-key');
    assert.equal(request.headers.get('idempotency-key'), `fanpit-feedback/${submission.submissionId}`);
    assert.deepEqual(await request.json(), {
      from: 'fanPit <fanpit@feedback.denelbjohn.in>',
      to: ['denelbjohn18@gmail.com'],
      subject: 'New fanPit feedback',
      text: submission.message,
    });
  }
});
