import { createHash } from 'node:crypto'

const wikidata = 'https://www.wikidata.org/w/api.php'
const commons = 'https://commons.wikimedia.org/w/api.php'
const subjectId = /^Q[1-9]\d{0,14}$/
const agent = 'fanPit/1.0 (https://fanpit-festival.vercel.app/)'
const maxPhotoBytes = 4 * 1024 * 1024
const maxOriginalPixels = 4_000_000
const photoInfo = {
  prop: 'imageinfo', iiprop: 'url|size|sha1|extmetadata', iiurlwidth: '500', iiextmetadatafilter: 'Artist|LicenseUrl',
}

// These outlines were checked on specific Commons revisions. The normal checks
// still apply to every other image, including replacements for these files.
const reviewedHeads = new Map([
  ['Q3445057', {
    filename: 'Future (rapper) 2014 (cropped).JPG',
    sha1: 'f6bbc111bd742602299cc842ba0e2934fd84eaa1',
    reference: [500, 666], bounds: [140, 82, 250, 232],
    outline: 'M183 178 C178 158 186 142 205 123 C228 99 255 86 286 86 C317 86 334 97 350 115 C373 123 392 144 387 167 C386 175 382 183 376 185 C380 205 378 224 372 242 C361 272 341 290 309 295 C273 304 253 282 224 274 C199 269 188 284 170 301 L152 291 C148 277 136 268 140 253 C142 246 150 241 150 234 C140 226 148 212 160 210 C171 207 174 194 183 178 Z',
  }],
  ['Q27671080', {
    filename: 'Playboi Carti (cropped).jpg',
    sha1: '18986c446f937722af38bc15b0a30a3491b620a8',
    reference: [500, 515], bounds: [157, 31, 166, 174],
    outline: 'M172 105C170 94 182 75 192 65C204 53 217 46 229 42C249 35 284 41 300 54C313 66 319 82 316 100C315 113 307 124 297 133C293 138 288 142 281 144C280 157 275 169 264 179C250 192 239 197 226 197C213 196 203 188 194 182C185 183 176 178 169 171C163 164 166 149 172 138C171 128 169 116 172 105Z',
  }],
  ['Q114050700', {
    filename: 'Ken Carson 2026 (cropped).jpg',
    sha1: '1788bf20025d95745a9036e1fb882e5752297952',
    reference: [407, 540], bounds: [107, 72, 191, 251],
    outline: 'M129 208C124 197 130 179 132 161C135 139 136 126 146 117C134 110 147 91 157 85C170 78 189 77 205 76C225 75 247 82 258 91C266 99 261 112 264 123C275 133 280 150 278 166C282 183 283 206 274 220C275 228 276 238 274 246C281 259 284 276 289 290C294 304 290 316 282 317C272 318 268 310 257 307C245 309 232 304 221 297C212 300 199 304 184 304C172 313 161 318 153 313C144 318 134 315 129 307C116 309 111 299 113 287C115 269 121 248 127 228C128 220 126 212 129 208Z',
  }],
])

function nameKey(name) {
  return name.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ')
}

async function lookup(endpoint, options, budget) {
  const url = new URL(endpoint)
  url.search = new URLSearchParams({ format: 'json', formatversion: '2', ...options }).toString()
  const timeout = AbortSignal.timeout(7_000)
  const response = await fetch(url, {
    headers: { 'user-agent': agent, 'api-user-agent': agent },
    signal: budget ? AbortSignal.any([budget, timeout]) : timeout,
  })
  if (!response.ok) throw new Error('Portrait catalog unavailable')
  const json = await response.json()
  if (json.error) throw new Error('Portrait catalog rejected the request')
  return json
}

function claims(entity, property) {
  return (entity?.claims?.[property] ?? [])
    .filter(statement => statement.rank !== 'deprecated')
    .sort((left, right) => Number(right.rank === 'preferred') - Number(left.rank === 'preferred'))
    .map(statement => statement.mainsnak?.datavalue?.value)
    .filter(value => value !== undefined)
}

const spotifyIdPattern = /^[A-Za-z0-9]{22}$/
const groupTypes = new Set(['Q215380', 'Q5741069']) // Musical group and rock band.

// The Spotify Wrapped acts that Wikidata's name search misses or can't distinguish.
const reviewedIdentities = new Map([
  ['ken carson', { subject: 'Q114050700', spotifyId: '3gBZUcNeVumkeeJ19CY2sX' }],
  ['sombr', { subject: 'Q133444448', spotifyId: '4G9NDjRyZFDlJKMRL8hx3S' }],
])

export async function resolveStageMedia({ name, spotifyId, subject }) {
  if (subject && subjectId.test(subject)) {
    const { entities } = await lookup(wikidata, { action: 'wbgetentities', ids: subject, props: 'claims' })
    const performer = entities?.[subject]
    return performer?.id === subject ? performerMedia(performer, spotifyId) : null
  }
  const key = nameKey(name)
  const reviewed = reviewedIdentities.get(key)
  if (reviewed && (!spotifyId || spotifyId === reviewed.spotifyId)) {
    const { entities } = await lookup(wikidata, { action: 'wbgetentities', ids: reviewed.subject, props: 'claims' })
    const performer = entities?.[reviewed.subject]
    if (performer?.id === reviewed.subject && claims(performer, 'P1902').includes(reviewed.spotifyId)) {
      return performerMedia(performer, reviewed.spotifyId)
    }
  }
  const { search } = await lookup(wikidata, { action: 'wbsearchentities', search: name, language: 'en', limit: '20' })
  const exact = (search ?? []).filter(item => subjectId.test(item.id) &&
    [item.label, item.match?.text, ...(item.aliases ?? [])].some(label => typeof label === 'string' && nameKey(label) === key))
  if (exact.length === 0) return null
  const { entities } = await lookup(wikidata, {
    action: 'wbgetentities', ids: [...new Set(exact.map(item => item.id))].join('|'), props: 'claims',
  })
  const performers = Object.values(entities ?? {}).filter(entity => subjectId.test(entity.id) &&
    (spotifyId
      ? claims(entity, 'P1902').includes(spotifyId)
      : claims(entity, 'P1902').some(value => spotifyIdPattern.test(value)) || claims(entity, 'P434').length > 0))
  if (performers.length !== 1) return null
  const [performer] = performers
  return performerMedia(performer, spotifyId)
}

function performerMedia(performer, spotifyId) {
  return {
    subject: performer.id,
    spotifyId: spotifyClaim(performer, spotifyId),
    isBand: claims(performer, 'P31').some(value => groupTypes.has(value?.id)),
  }
}

function spotifyClaim(entity, knownId) {
  if (knownId) return knownId
  const ids = [...new Set(claims(entity, 'P1902').filter(value => spotifyIdPattern.test(value)))]
  return ids.length === 1 ? ids[0] : null
}

function safeUrl(value, hosts) {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value.replace(/^http:/, 'https:'))
    return url.protocol === 'https:' && hosts.includes(url.host) && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}

function readCredit(filename, photo) {
  const metadata = photo?.extmetadata
  const source = safeUrl(photo?.descriptionurl, ['commons.wikimedia.org'])
  const license = safeUrl(metadata?.LicenseUrl?.value, ['creativecommons.org', 'www.creativecommons.org'])
  const author = metadata?.Artist?.value?.replace(/<[^>]*>/g, '').replaceAll('&amp;', '&').trim()
  const label = license?.pathname.match(/^\/licenses\/(by|by-sa)\/(\d\.\d)(?:\/.*)?$/i)
  const zero = license && /^\/publicdomain\/zero\/1\.0(?:\/.*)?$/i.test(license.pathname)
  if (!source || !license || !author || (!label && !zero)) return null
  return {
    author,
    sourceUrl: source.href,
    title: filename.replace(/\.[^.]+$/, '').replaceAll('_', ' '),
    license: label ? 'CC ' + label[1].toUpperCase() + ' ' + label[2] : 'CC0 1.0',
    licenseUrl: license.href,
  }
}

async function downloadPhoto(url, budget) {
  const response = await fetch(url, {
    headers: { 'user-agent': agent },
    redirect: 'error',
    signal: AbortSignal.any([budget, AbortSignal.timeout(8_000)]),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Portrait photo unavailable')
  if (!/^image\/(jpeg|png|webp)\b/i.test(response.headers.get('content-type') ?? '') || !response.body) return null
  const reader = response.body.getReader()
  let bytes = 0
  const chunks = []
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return Buffer.concat(chunks, bytes)
      bytes += value.length
      if (bytes > maxPhotoBytes) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
}

export async function renderPortrait(subject) {
  if (!subjectId.test(subject)) return null
  const budget = AbortSignal.timeout(38_000)
  let downloadError
  async function download(url, original) {
    if (original) {
      const thumb = await downloadPhoto(url, budget).catch(() => null)
      if (thumb?.length) return thumb
    }
    return downloadPhoto(original ?? url, budget).catch(error => {
      downloadError = error
      return null
    })
  }

  const reviewed = reviewedHeads.get(subject)
  if (reviewed) {
    const { query } = await lookup(commons, { action: 'query', titles: `File:${reviewed.filename}`, ...photoInfo }, budget)
    const photo = query?.pages?.[0]?.imageinfo?.[0]
    const credit = readCredit(reviewed.filename, photo)
    const original = safeUrl(photo?.url, ['upload.wikimedia.org'])
    if (credit && original && photo.sha1 === reviewed.sha1) {
      const bytes = await download(original)
      if (bytes && createHash('sha1').update(bytes).digest('hex') === reviewed.sha1) {
        const { renderReviewedHead } = await import('./cutout.mjs')
        const webp = await renderReviewedHead(bytes, reviewed)
        if (webp) return { webp: webp.toString('base64'), credit }
      }
    }
  }

  const { entities } = await lookup(wikidata, { action: 'wbgetentities', ids: subject, props: 'claims' }, budget)
  const filenames = [...new Set(claims(entities?.[subject], 'P18')
    .filter(value => typeof value === 'string' && /^[^|]{1,250}\.(?:jpe?g|png|webp)$/i.test(value)))].slice(0, 3)
  const tried = new Set()
  async function tryPhotos(pages, limit) {
    let attempts = 0
    for (const page of pages) {
      budget.throwIfAborted()
      const filename = (page.title ?? '').replace(/^File:/, '')
      if (!filename || /\b(?:wax (?:figure|museum)|signature|logo|sig|album cover)\b/i.test(filename)) continue
      const photo = page.imageinfo?.[0]
      const credit = readCredit(filename, photo)
      const thumb = safeUrl(photo?.thumburl, ['upload.wikimedia.org', 'thumb.wikimedia.org'])
      const original = photo?.size <= maxPhotoBytes && photo.width * photo.height <= maxOriginalPixels
        ? safeUrl(photo.url, ['upload.wikimedia.org']) : null
      const url = thumb ?? original
      if (!credit || !url || tried.has(url.href)) continue
      if (attempts++ >= limit) break
      tried.add(url.href)
      const bytes = await download(url, original && original.pathname !== url.pathname ? original : null)
      if (!bytes?.length) continue
      const { isolateHead } = await import('./cutout.mjs')
      const webp = await isolateHead(bytes)
      if (webp) return { webp: webp.toString('base64'), credit }
    }
    return null
  }

  if (filenames.length) {
    const { query } = await lookup(commons, {
      action: 'query', titles: filenames.map(file => 'File:' + file).join('|'), redirects: '1', ...photoInfo,
    }, budget)
    const listed = await tryPhotos(query?.pages ?? [], 3)
    if (listed) return listed
  }
  // Keep the fallback tied to the verified subject rather than a text search.
  const { query } = await lookup(commons, {
    action: 'query', generator: 'search', gsrnamespace: '6', gsrlimit: '20',
    gsrsearch: `haswbstatement:P180=${subject} filetype:bitmap`, ...photoInfo,
  }, budget)
  const pages = (query?.pages ?? []).sort((a, b) => (a.index ?? Infinity) - (b.index ?? Infinity))
  const found = await tryPhotos(pages, 9)
  if (found) return found
  if (downloadError) throw downloadError
  return null
}
