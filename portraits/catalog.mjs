const wikidata = 'https://www.wikidata.org/w/api.php'
const commons = 'https://commons.wikimedia.org/w/api.php'
const subjectId = /^Q[1-9]\d{0,14}$/
const agent = 'fanPit/1.0 (https://fanpit-festival.vercel.app/)'
const maxPhotoBytes = 4 * 1024 * 1024
const photoInfo = {
  prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '500', iiextmetadatafilter: 'Artist|LicenseUrl',
}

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

export async function resolvePortraitSubject({ name, spotifyId }) {
  const { search } = await lookup(wikidata, { action: 'wbsearchentities', search: name, language: 'en', limit: '20' })
  const exact = (search ?? []).filter(item => subjectId.test(item.id) &&
    [item.label, item.match?.text, ...(item.aliases ?? [])].some(label => typeof label === 'string' && nameKey(label) === nameKey(name)))
  if (exact.length === 0) return null
  const { entities } = await lookup(wikidata, {
    action: 'wbgetentities', ids: [...new Set(exact.map(item => item.id))].join('|'), props: 'claims',
  })
  const performers = Object.values(entities ?? {}).filter(entity => subjectId.test(entity.id) &&
    claims(entity, 'P31').some(value => value.id === 'Q5') &&
    (spotifyId
      ? claims(entity, 'P1902').includes(spotifyId)
      : claims(entity, 'P1902').length > 0 || claims(entity, 'P434').length > 0))
  return performers.length === 1 ? performers[0].id : null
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
  const { entities } = await lookup(wikidata, { action: 'wbgetentities', ids: subject, props: 'claims' }, budget)
  const filenames = [...new Set(claims(entities?.[subject], 'P18')
    .filter(value => typeof value === 'string' && /^[^|]{1,250}\.(?:jpe?g|png|webp)$/i.test(value)))].slice(0, 3)
  const tried = new Set()
  let downloadError
  async function tryPhotos(pages, limit) {
    let attempts = 0
    for (const page of pages) {
      budget.throwIfAborted()
      const filename = (page.title ?? '').replace(/^File:/, '')
      if (!filename || /\b(?:wax (?:figure|museum)|signature|logo|sig|album cover)\b/i.test(filename)) continue
      const photo = page.imageinfo?.[0]
      const credit = readCredit(filename, photo)
      const url = safeUrl(photo?.thumburl, ['upload.wikimedia.org', 'thumb.wikimedia.org'])
      if (!credit || !url || tried.has(url.href)) continue
      if (attempts++ >= limit) break
      tried.add(url.href)
      const bytes = await downloadPhoto(url, budget).catch(error => {
        downloadError = error
        return null
      })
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
