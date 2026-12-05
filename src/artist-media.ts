import { useEffect, useState } from 'react'
import { artistKey, stageMediaPicks } from './stage-media-picks.ts'
import type { ArtistPortrait } from './stage-media-picks.ts'

const wikipedia = 'https://en.wikipedia.org/w/api.php'
const commons = 'https://commons.wikimedia.org/w/api.php'
const musicRoles = /\b(singer|rapper|musician|songwriter|composer|band|boy\s+group|girl\s+group|vocal(?:ist| group)|music(?:al)? (?:group|duo|trio|producer)|disc jockey|dj|record producer)\b/i
const wikiDisambiguators = ['musician', 'singer', 'rapper', 'band', 'DJ', 'singer-songwriter']
const photoHosts = ['https://upload.wikimedia.org', 'https://thumb.wikimedia.org']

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
    'Api-User-Agent': 'fanPit/1.0 (https://fanpit-festival.vercel.app/)',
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
  return {
    url: url.href,
    sourceUrl: source.href,
    title: page.pageimage.replace(/\.[^.]+$/, '').replaceAll('_', ' '),
    author,
    license,
    licenseUrl: licenseUrl.href,
    width: photo.thumbwidth,
    height: photo.thumbheight,
  }
}

export function useArtistPortrait(artistName: string): ArtistPortrait | null {
  const key = artistKey(artistName)
  const pick = stageMediaPicks.get(key)?.portrait
  const [result, setResult] = useState<{ key: string; portrait: ArtistPortrait | null }>()

  useEffect(() => {
    if (pick) return

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 8000)
    let active = true
    void loadArtistPortrait(artistName, controller.signal).then(portrait => {
      if (active) setResult({ key, portrait })
    }, () => {}).finally(() => window.clearTimeout(timeout))

    return () => {
      active = false
      controller.abort()
      window.clearTimeout(timeout)
    }
  }, [artistName, key, pick])

  return pick ?? (result?.key === key ? result.portrait : null)
}
