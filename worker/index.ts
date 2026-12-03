import { ARTIST_ID, handleApiRequest, stageMetadata } from './handler.ts';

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
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const { method } = request;
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return handleApiRequest(request, env.DB, pathname, request.headers.get('cf-connecting-ip'));
    }
    const match = /^\/stage\/([a-z0-9-]+)(?:\/2026)?\/?$/.exec(pathname);
    if (match && ARTIST_ID.test(match[1]) && (method === 'GET' || method === 'HEAD')) {
      return stagePage(request, url, env, match[1]);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
