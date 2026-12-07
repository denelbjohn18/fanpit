import type { Page, PSM } from 'tesseract.js'
import type { CardStats } from './ocr.ts'

type Rectangle = [x: number, y: number, width: number, height: number]
type ListRow = { name: string; confidence: number; centerX: number; centerY: number }

const artistRow = /^([1-5])[.)]?\s+([^\n]{1,120})$/u
const referenceGap = 108
const referenceFirstRow = 1878
const referenceCenter = 750
const cropPadding = 16

// Spotify's five-card export uses two tilted cards above three overlapping cards.
// Measure the numbered list first so the crop follows the artwork inside pasted screenshots.
const statsWindows: Array<{ tilt: number; name: Rectangle; percentile: Rectangle; rank: Rectangle }> = [
  { tilt: -4, name: [240, 794, 429, 114], percentile: [245, 995, 108, 57], rank: [415, 974, 166, 63] },
  { tilt: 4, name: [750, 801, 404, 110], percentile: [752, 968, 87, 54], rank: [905, 985, 144, 56] },
  { tilt: -3, name: [123, 1488, 351, 107], percentile: [130, 1655, 94, 53], rank: [270, 1643, 151, 56] },
  { tilt: 0, name: [543, 1474, 347, 117], percentile: [549, 1645, 96, 52], rank: [687, 1643, 157, 58] },
  { tilt: 4, name: [959, 1474, 302, 139], percentile: [949, 1646, 94, 53], rank: [1043, 1650, 151, 61] },
]

export function hasCollectionEvidence(text: string) {
  if (/\bmy\s+top\s+artists\b/i.test(text)) return true
  const numberedRows = text.split('\n').flatMap((line) => artistRow.exec(line.trim())?.[1] ?? [])
  return new Set(numberedRows).size >= 3
}

function rankedRows(page: Page): ListRow[] | null {
  const rows = new Map<number, ListRow>()
  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        const match = artistRow.exec(line.text.trim())
        if (!match || !/[\p{L}\p{N}]/u.test(match[2])) continue
        const index = Number(match[1])
        const { x0, x1, y0, y1 } = line.bbox
        const row = {
          name: match[2].trim(),
          confidence: line.confidence,
          centerX: (x0 + x1) / 2,
          centerY: (y0 + y1) / 2,
        }
        if ((rows.get(index)?.confidence ?? -1) < row.confidence) rows.set(index, row)
      }
    }
  }
  if (rows.size !== 5) return null
  const ordered = Array.from({ length: 5 }, (_, index) => rows.get(index + 1)!)
  const gap = (ordered[4].centerY - ordered[0].centerY) / 4
  if (gap <= 0 || ordered.some((row, index) => Math.abs(row.centerY - ordered[0].centerY - gap * index) > gap * 0.24)) return null
  return ordered
}

type Raster = { pixels: Uint8Array; width: number; height: number }

function grayRaster(source: HTMLCanvasElement): Raster {
  const { width, height } = source
  const { data } = source.getContext('2d')!.getImageData(0, 0, width, height)
  const pixels = new Uint8Array(width * height)
  for (let index = 0; index < pixels.length; index++) {
    pixels[index] = 0.299 * data[index * 4] + 0.587 * data[index * 4 + 1] + 0.114 * data[index * 4 + 2]
  }
  return { pixels, width, height }
}

function cubic(left: number, center: number, right: number, next: number, fraction: number) {
  return center + 0.5 * fraction * (right - left +
    fraction * (2 * left - 5 * center + 4 * right - next + fraction * (3 * (center - right) + next - left)))
}

function makeCrop(
  source: Raster,
  [left, top, sourceWidth, sourceHeight]: Rectangle,
  width: number,
  height: number,
  tilt: number,
  threshold?: number,
  stretch = 1,
  enhance = false,
) {
  const pixels = new Uint8ClampedArray(width * height)
  const angle = tilt * Math.PI / 180
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const pixel = (x: number, y: number) => x >= 0 && x < source.width && y >= 0 && y < source.height
    ? source.pixels[y * source.width + x] : 24
  // Sample the same pixels in desktop and mobile browsers, whose canvas smoothing differs.
  for (let y = 0; y < height; y++) {
    const dy = y + 0.5 - height / 2
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - width / 2
      const sx = left + (cos * dx - sin * dy + width / 2) * sourceWidth / width - 0.5
      const sy = top + (sin * dx + cos * dy + height / 2) * sourceHeight / height - 0.5
      const ix = Math.floor(sx), iy = Math.floor(sy)
      const row = (row: number) => cubic(pixel(ix - 1, row), pixel(ix, row), pixel(ix + 1, row), pixel(ix + 2, row), sx - ix)
      pixels[y * width + x] = cubic(row(iy - 1), row(iy), row(iy + 1), row(iy + 2), sy - iy)
    }
  }
  const ink = new Uint8ClampedArray(pixels.length)
  const radius = enhance ? 3 : 1
  const strength = enhance ? 2.6 : 1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      const value = pixels[index]
      const adjusted = x >= radius && x + radius < width && y >= radius && y + radius < height
        ? value * (1 + strength) - strength * (pixels[index - radius] + pixels[index + radius] +
          pixels[index - width * radius] + pixels[index + width * radius]) / 4
        : value
      ink[index] = threshold === undefined ? 255 - (enhance ? adjusted : value) : adjusted >= threshold ? 0 : 255
    }
  }
  const crop = document.createElement('canvas')
  const inkWidth = Math.round(width * stretch)
  crop.width = inkWidth + cropPadding * 2
  crop.height = height + cropPadding * 2
  const context = crop.getContext('2d')!
  const image = context.createImageData(crop.width, crop.height)
  image.data.fill(255)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < inkWidth; x++) {
      const sx = Math.max(0, Math.min(width - 1, (x + 0.5) * width / inkWidth - 0.5))
      const low = Math.floor(sx)
      const fraction = sx - low
      const gray = ink[y * width + low] * (1 - fraction) + ink[y * width + Math.min(width - 1, low + 1)] * fraction
      const index = ((y + cropPadding) * crop.width + x + cropPadding) * 4
      image.data[index] = image.data[index + 1] = image.data[index + 2] = gray
    }
  }
  context.putImageData(image, 0, 0)
  return crop
}

export function selectCardStat(readings: Array<{ value: number | null; confidence: number }>): number | null {
  const counts = new Map<number, { count: number; confidence: number }>()
  for (const { value, confidence } of readings) {
    if (value === null) continue
    const previous = counts.get(value)
    counts.set(value, { count: (previous?.count ?? 0) + 1, confidence: Math.max(previous?.confidence ?? 0, confidence) })
  }
  const [best, next] = [...counts].sort((left, right) => right[1].count - left[1].count)
  if (!best || best[1].count < 2 || best[1].count <= (next?.[1].count ?? 0)) return null
  if (next && next[1].confidence >= 65 && next[1].count >= best[1].count - 1) return null
  return best[1].confidence >= 52 || best[1].count >= 3 ? best[0] : null
}

function artistKey(name: string) {
  return name.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

function nameDistance(left: string, right: string) {
  let row = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let i = 0; i < left.length; i++) {
    const next = [i + 1]
    for (let j = 0; j < right.length; j++) {
      next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + Number(left[i] !== right[j])))
    }
    row = next
  }
  return row[right.length]
}

function betterArtistName(
  row: ListRow,
  titles: Array<{ name: string; confidence: number }>,
  checks: Array<{ name: string; confidence: number }>,
) {
  const listKey = artistKey(row.name)
  const candidates = [row, ...checks, ...titles]
  const variants = new Map<string, Array<{ name: string; confidence: number }>>()
  for (const candidate of candidates) {
    const key = artistKey(candidate.name)
    if (key !== listKey && (key.length < 4 || listKey.endsWith(key) || nameDistance(key, listKey) > 2)) continue
    const matches = variants.get(key) ?? []
    matches.push(candidate)
    variants.set(key, matches)
  }
  const groups = [...variants.values()].map((matches) => {
    const best = [...matches].sort((left, right) => right.confidence - left.confidence)[0]
    const titleMatches = matches.filter((match) => titles.includes(match))
    const titleAgreement = titleMatches.length >= 2 && row.confidence < 70 ? 30 : 0
    return { best, score: best.confidence + 14 * matches.length + titleAgreement }
  }).sort((left, right) => right.score - left.score)
  return groups[0].best.name.replace(/([a-z])([A-Z][a-z])/g, '$1 $2')
}

export async function readArtistCollection(
  canvas: HTMLCanvasElement,
  psm: typeof PSM,
  recognize: (image: HTMLCanvasElement, blocks?: boolean) => Promise<Page>,
  parameters: (mode: PSM, whitelist?: string) => Promise<unknown>,
  parse: { percentile: (text: string) => number | null; rank: (text: string) => number | null },
  progress: (value: number) => void,
): Promise<CardStats[] | null> {
  const { width, height } = canvas
  const raster = grayRaster(canvas)
  const lower: Rectangle = [width * 0.14, height * 0.64, width * 0.72, height * 0.31]
  const listWidth = 950
  const listHeight = Math.round(lower[3] / lower[2] * listWidth)
  await parameters(psm.SINGLE_BLOCK)
  const listImage = makeCrop(raster, lower, listWidth, listHeight, 0)
  const rows = rankedRows(await recognize(listImage, true))
  if (!rows) return null

  const listScale = lower[2] / listWidth
  const centers = rows.map((row) => row.centerX).sort((a, b) => a - b)
  const center = (centers[2] - cropPadding) * listScale + lower[0]
  const first = (rows[0].centerY - cropPadding) * listScale + lower[1]
  const scale = (rows[4].centerY - rows[0].centerY) / (referenceGap * 4) * listScale
  const cardCrop = ([x, y, w, h]: Rectangle, tilt: number, cutoff?: number, stretch?: number, enhance?: boolean) =>
    makeCrop(raster, [center + (x - referenceCenter) * scale, first + (y - referenceFirstRow) * scale, w * scale, h * scale],
      w, h, tilt, cutoff, stretch, enhance)

  const cards: CardStats[] = rows.map(({ name }) => ({
    artistName: name.replace(/([a-z])([A-Z][a-z])/g, '$1 $2'),
    percentile: null,
    rank: null,
  }))
  for (const [index, crop] of statsWindows.entries()) {
    try {
      await parameters(psm.SINGLE_BLOCK)
      const titleReads = []
      // The right-hand card often sits behind its neighbor. Its numbered list row has the full name.
      for (const threshold of index < 4 ? [undefined, 158, 201] : []) {
        const result = await recognize(cardCrop(crop.name, crop.tilt, threshold))
        titleReads.push({ name: result.text.trim().replace(/\s+/gu, ' '), confidence: result.confidence })
      }
      await parameters(psm.SINGLE_LINE)
      const checks = []
      for (const threshold of [undefined, 130]) {
        const checkRow = await recognize(cardCrop([365, referenceFirstRow + index * referenceGap - 29, 789, 71], 0, threshold))
        const checkMatch = artistRow.exec(checkRow.text.trim())
        if (checkMatch && Number(checkMatch[1]) === index + 1) checks.push({ name: checkMatch[2], confidence: checkRow.confidence })
      }
      const artistName = betterArtistName(rows[index], titleReads, checks)
      await parameters(psm.SINGLE_LINE, '0123456789,.%')
      const card = cards[index]
      card.artistName = artistName
      for (const stat of ['percentile', 'rank'] as const) {
        const readings = []
        const variants: Array<[number | undefined, number, boolean]> = [
          [undefined, 1.18, false], [137, 1.4, false], [158, 1.55, false],
          [179, 1.45, false], [198, 1.24, false], [214, 1.15, false],
        ]
        if (scale < 0.4) variants.push(
          [155, 0.96, true], [155, 1.22, true], [155, 1.48, true],
          [undefined, 1.22, true], [undefined, 1.48, true], [135, 1.18, true],
          [175, 0.96, true], [175, 1.22, true], [175, 1.48, true], [164, 1.34, true],
        )
        for (const [threshold, stretch, enhance] of variants) {
          const { text, confidence } = await recognize(cardCrop(crop[stat], crop.tilt, threshold, stretch, enhance))
          const value = text.trim()
          const readable = stat === 'percentile' ? /^(?:0?[.,]\d+|[1-9]\d*(?:[.,]\d+)?)\s*%$/.test(value)
            : /^(?:[1-9]\d*|[1-9]\d{0,2}(?:[.,]\d{3})+)$/.test(value)
          readings.push({ value: readable ? parse[stat](value) : null, confidence })
        }
        const value = selectCardStat(readings)
        const smallRank = stat === 'rank' && value !== null && value < 1000
        if (!smallRank || readings.filter((reading) => reading.value === value && reading.confidence >= 80).length >= 3) {
          card[stat] = value
        }
      }
    } catch {
      // Keep the names and any already-read values if the supplemental reads exhaust the time budget.
      break
    }
    progress(0.28 + (index + 1) * 0.144)
  }
  return cards
}
