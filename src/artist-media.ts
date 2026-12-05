import { useEffect, useState } from 'react'
import { stageMediaPicks } from './stage-media-picks.ts'
import type { ArtistPortrait, StageTrack } from './stage-media-picks.ts'

export interface ArtistMedia {
  status: 'loading' | 'ready' | 'unavailable'
  portrait: ArtistPortrait | null
  track: StageTrack | null
}

const loading: ArtistMedia = { status: 'loading', portrait: null, track: null }
const musicStore = 'https://itunes.apple.com'
const wikipedia = 'https://en.wikipedia.org/w/api.php'
const commons = 'https://commons.wikimedia.org/w/api.php'
const musicRoles = /\b(singer|rapper|musician|songwriter|composer|band|boy\s+group|girl\s+group|vocal(?:ist| group)|music(?:al)? (?:group|duo|trio|producer)|disc jockey|dj|record producer)\b/i
const wikiDisambiguators = ['musician', 'singer', 'rapper', 'band', 'DJ', 'singer-songwriter']
const photoHosts = ['https://upload.wikimedia.org', 'https://thumb.wikimedia.org']

function artistKey(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
}

function catalogSpelling(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, '').trim().replace(/\s+/g, ' ')
}

async function loadJson<T>(endpoint: string, query: Record<string, string>, signal: AbortSignal, headers?: HeadersInit): Promise<T> {
  const url = new URL(endpoint)
  url.search = new URLSearchParams(query).toString()
  const response = await fetch(url, { signal, headers })
  if (!response.ok) throw new Error('Artist catalog unavailable')
  return response.json()
}

function safeLink(value: string | undefined, origins: string[]) {
  if (!value) return null
  try {
    const url = new URL(value)
    return origins.includes(url.origin) && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}

interface AppleRecord {
  artistId?: number
  artistName?: string
  trackName?: string
  trackViewUrl?: string
}

export async function loadArtistTrack(artistName: string, signal: AbortSignal): Promise<StageTrack | null> {
  const search = await loadJson<{ results: AppleRecord[] }>(`${musicStore}/search`, {
    term: artistName, entity: 'musicArtist', attribute: 'artistTerm', limit: '20', country: 'US',
  }, signal)
  const key = artistKey(artistName)
  const equivalent = search.results.filter(record => record.artistName && artistKey(record.artistName) === key && Number.isSafeInteger(record.artistId))
  const exact = equivalent.filter(record => record.artistName && catalogSpelling(record.artistName) === catalogSpelling(artistName))
  const matches = exact.length > 0 ? exact : equivalent
  const id = matches[0]?.artistId
  if (!id || matches.some(record => record.artistId !== id)) return null

  const catalog = await loadJson<{ results: AppleRecord[] }>(`${musicStore}/lookup`, {
    id: String(id), entity: 'song', limit: '12', sort: 'popular', country: 'US',
  }, signal)
  const choices = new Map<string, StageTrack>()
  for (const record of catalog.results) {
    if (record.artistId !== id || !record.trackName || !record.artistName) continue
    const url = safeLink(record.trackViewUrl, ['https://music.apple.com'])
    if (!url || !/^\/us\/(?:album\/[^/]+\/\d+|song\/(?:[^/]+\/)?\d+)$/.test(url.pathname)) continue
    if (url.pathname.startsWith('/us/album/') && !/^\d+$/.test(url.searchParams.get('i') ?? '')) continue
    const title = artistKey(record.trackName)
    if (choices.has(title)) continue
    url.searchParams.delete('uo')
    choices.set(title, {
      title: record.trackName, artist: record.artistName, url: url.href,
      embedUrl: `https://embed.music.apple.com${url.pathname}${url.search}`,
    })
    if (choices.size === 4) break
  }
  const tracks = [...choices.values()]
  return tracks[Math.floor(Math.random() * tracks.length)] ?? null
}

interface WikiPage {
  title?: string
  description?: string
  pageimage?: string
}

interface WikiPhoto {
  thumburl?: string
  thumbwidth?: number
  thumbheight?: number
  descriptionurl?: string
  extmetadata?: { Artist?: { value?: string }; LicenseShortName?: { value?: string }; LicenseUrl?: { value?: string } }
}

function wikiRequest<T>(endpoint: string, query: Record<string, string>, signal: AbortSignal) {
  return loadJson<{ query?: T }>(endpoint, { action: 'query', origin: '*', format: 'json', formatversion: '2', maxage: '300', smaxage: '900', ...query }, signal, {
    'Api-User-Agent': 'Fan Roll Call/1.0 (https://fan-roll-call.vercel.app/)',
  })
}

export async function loadArtistPortrait(artistName: string, signal: AbortSignal): Promise<ArtistPortrait | null> {
  if (/[|#[\]{}<>]/.test(artistName)) return null
  const result = await wikiRequest<{ pages?: WikiPage[]; redirects?: { from: string; to: string }[] }>(wikipedia, {
    titles: [artistName, ...wikiDisambiguators.map(role => `${artistName} (${role})`)].join('|'),
    redirects: '1', prop: 'description|pageimages', piprop: 'name', pilicense: 'free',
  }, signal)
  const candidates = (result.query?.pages ?? []).filter(page =>
    musicRoles.test(page.description ?? '') && page.pageimage && /\.(?:jpe?g|webp|png)$/i.test(page.pageimage) &&
    !/\b(?:logo|signature|wordmark|album cover)\b/i.test(page.pageimage.replaceAll('_', ' ')),
  )
  const canonical = result.query?.redirects?.find(item => artistKey(item.from) === artistKey(artistName))?.to ?? artistName
  const page = candidates.find(item => item.title && artistKey(item.title) === artistKey(canonical)) ??
    (candidates.length === 1 ? candidates[0] : undefined)
  if (!page?.pageimage) return null

  const metadata = await wikiRequest<{ pages?: { imageinfo?: WikiPhoto[] }[] }>(commons, {
    titles: `File:${page.pageimage}`, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '400',
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl',
  }, signal)
  const photo = metadata.query?.pages?.[0]?.imageinfo?.[0]
  const url = safeLink(photo?.thumburl, photoHosts)
  const source = safeLink(photo?.descriptionurl, ['https://commons.wikimedia.org'])
  const license = photo?.extmetadata?.LicenseShortName?.value ?? ''
  const licenseUrl = safeLink(photo?.extmetadata?.LicenseUrl?.value?.replace(/^http:/, 'https:'), ['https://creativecommons.org'])
  const author = photo?.extmetadata?.Artist?.value?.replace(/<[^>]*>/g, '').replaceAll('&amp;', '&').trim()
  if (!url || !source || !licenseUrl || !author || !photo?.thumbwidth || !photo.thumbheight ||
      !/^CC (?:BY(?:-SA)?|0)(?: \d(?:\.\d)?)?$/i.test(license)) return null
  return { url: url.href, sourceUrl: source.href, author, license, licenseUrl: licenseUrl.href, width: photo.thumbwidth, height: photo.thumbheight }
}

export function useArtistMedia(artistName: string): ArtistMedia {
  const key = artistKey(artistName)
  const pick = stageMediaPicks.get(key)
  const [initial, setMedia] = useState<{ key: string; media: ArtistMedia }>()

  useEffect(() => {
    if (pick) return

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 8000)
    let active = true
    function update(changes: Partial<ArtistMedia>) {
      if (!active) return
      setMedia(previous => ({ key, media: { ...(previous?.key === key ? previous.media : loading), ...changes } }))
    }

    const portrait = loadArtistPortrait(artistName, controller.signal).then(value => update({ portrait: value }), () => {})
    const track = loadArtistTrack(artistName, controller.signal).then(
      value => update({ track: value, status: value ? 'ready' : 'unavailable' }),
      () => update({ status: 'unavailable' }),
    )
    void Promise.all([portrait, track]).then(() => window.clearTimeout(timeout))

    return () => {
      active = false
      controller.abort()
      window.clearTimeout(timeout)
    }
  }, [artistName, key, pick])

  if (pick) return { status: 'ready', ...pick }
  return initial?.key === key ? initial.media : loading
}
