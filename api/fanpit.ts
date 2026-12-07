import { createClient } from '@libsql/client/web';
import { waitUntil } from '@vercel/functions';
import { handleApiRequest, stageMetadata } from '../worker/handler.ts';
import type { SqlDatabase } from '../worker/database.ts';
import { createFeedbackSender } from '../worker/feedback.ts';
import { tursoDatabase } from '../worker/turso.ts';
import { resolveStageMedia, renderPortrait } from '../portraits/catalog.mjs';

function database() {
  const { TURSO_DATABASE_URL, TURSO_AUTH_TOKEN } = process.env;
  if (!TURSO_DATABASE_URL || !TURSO_AUTH_TOKEN) return null;
  return tursoDatabase(createClient({ url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN }));
}

const db = database();
const sendFeedback = createFeedbackSender(process.env.RESEND_API_KEY);
const stagePath = /^\/stage\/([a-z0-9-]+)\/2026\/?$/;
const defaultMetadata = `<title>fanPit · 2026</title>
  <meta name="description" content="Drop a Wrapped artist card and find your spot in the crowd. A festival built by fans.">`;

async function stagePage(request: Request, url: URL, artistId: string, database: SqlDatabase | null) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  const metadata = database ? await stageMetadata(url, database, artistId) : null;
  const page = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#151513">
  ${metadata ?? defaultMetadata}
  <link rel="icon" href="/favicon.png" type="image/png" sizes="64x64">
  <link rel="stylesheet" crossorigin href="/assets/app.css">
  <script type="module" crossorigin src="/assets/app.js"></script>
</head>
<body><div id="root"></div></body>
</html>`;
  return new Response(request.method === 'HEAD' ? null : page, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const destination = url.pathname === '/api/fanpit' ? url.searchParams.get('__requestPath') : null;
    if (destination) {
      url.pathname = destination;
      url.searchParams.delete('__requestPath');
    }
    const stage = stagePath.exec(url.pathname);
    if (stage) return stagePage(request, url, stage[1], db);

    if (!db) {
      return Response.json({ error: 'The live festival database is currently unavailable.' }, {
        status: 503,
        headers: { 'cache-control': 'no-store' },
      });
    }
    const forwardedRequest = destination ? new Request(url, request) : request;
    return handleApiRequest(forwardedRequest, db, undefined, request.headers.get('x-vercel-forwarded-for'),
      { waitUntil, resolve: resolveStageMedia, render: renderPortrait }, sendFeedback);
  },
};
