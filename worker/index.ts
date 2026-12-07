import { ARTIST_ID, handleApiRequest, stageMetadata } from './handler.ts';
import type { PortraitProcessor } from './portraits.ts';
import { createFeedbackSender } from './feedback.ts';

function portraitService(endpoint: string): PortraitProcessor {
  async function run<T>(path: string, body: unknown): Promise<T> {
    const response = await fetch(new URL(path, endpoint), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(55_000),
    });
    if (!response.ok) throw new Error('Portrait processor unavailable');
    return response.json<T>();
  }
  return {
    resolve: artist => run('/resolve', artist),
    render: subject => run('/render', { subject }),
  };
}

async function stagePage(request: Request, url: URL, env: Env, artistId: string) {
  const asset = await env.ASSETS.fetch(new Request(new URL('/', url), { method: request.method }));
  if (!asset.ok || request.method === 'HEAD') return asset;
  const metadata = await stageMetadata(url, env.DB, artistId);
  if (!metadata) return asset;
  return new HTMLRewriter()
    .on('title, link[rel="canonical"], meta[name="description"], meta[property^="og:"], meta[name^="twitter:"]', {
      element(element) { element.remove(); },
    })
    .on('head', { element(element) { element.append(metadata, { html: true }); } })
    .transform(asset);
}

export default {
  async fetch(request, env: Env & { PORTRAIT_PROCESSOR_URL?: string; RESEND_API_KEY?: string }, ctx): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const { method } = request;
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      const portraits = env.PORTRAIT_PROCESSOR_URL
        ? { ...portraitService(env.PORTRAIT_PROCESSOR_URL), waitUntil: ctx.waitUntil.bind(ctx) }
        : undefined;
      return handleApiRequest(request, env.DB, pathname, request.headers.get('cf-connecting-ip'), portraits,
        createFeedbackSender(env.RESEND_API_KEY));
    }
    const match = /^\/stage\/([a-z0-9-]+)(?:\/2026)?\/?$/.exec(pathname);
    if (match && ARTIST_ID.test(match[1]) && (method === 'GET' || method === 'HEAD')) {
      return stagePage(request, url, env, match[1]);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
