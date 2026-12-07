import type { Worker } from 'tesseract.js'
import { hasCollectionEvidence, readArtistCollection } from './ocr-collection.ts'

export interface CardStats {
  artistName: string | null
  percentile: number | null
  rank: number | null
}

const storyHeading = /^your\s+top\s+artist\s*$/im
const exportHeading = /^my\s+(?:top|#\s*[1-5])\s+artist\s*$/im
const carouselCaptions = /\btop\s*fan[^\n]*\bglobal\s*fan\b/i
const percentileLabel = /\btop\s*(?:fans?\b(?:\s*percent(?:age)?)?|listeners?\b)\s*%?/i
const rankLabel = /\bglobal\s*(?:fan|listener)\b\s*(?:#|no\.?|number|rank)?/i
const otherLabel = /\b(?:listening\s+power|first\s+stream|tracks\s+played|days\s+listened|top\s+song|minutes\s+listened)\b/i
const allLabels = [percentileLabel, rankLabel, otherLabel]
const numericPrefix = '[#:]?\\s*(\\d(?:[0-9, .\u2019\x27]*\\d)?|[.,]\\d+)\\s*'
const percentileAfterLabel = new RegExp('^' + numericPrefix + '%?\\s*$')
const rankAfterLabel = new RegExp('^' + numericPrefix + '$')
const percentageToken = /(?:\d+(?:[.,]\d+)?|[.,]\d+)\s*%/g

function normalizedNumbers(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) % 16))
    .replaceAll('\u066b', '.')
    .replaceAll('\u066c', ',')
    .replaceAll('\u066a', '%')
}

export function parsePercentile(value: string): number | null {
  const cleaned = normalizedNumbers(value).trim().replace(/\s*%$/, '').replace(',', '.')
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(cleaned)) return null
  const number = Number(cleaned)
  return number > 0 && number <= 100 ? number : null
}

export function parseRank(value: string): number | null {
  const cleaned = normalizedNumbers(value).trim().replace(/^#\s*/, '')
  if (!/^(?:\d+|\d{1,3}(?:[., '\u2019]\d{3})+)$/.test(cleaned)) return null
  const number = Number(cleaned.replace(/\D/g, ''))
  return Number.isSafeInteger(number) && number > 0 ? number : null
}

function statAfterLabel(
  lines: string[],
  label: RegExp,
  numberPattern: RegExp,
  parse: (value: string) => number | null,
) {
  for (const [index, line] of lines.entries()) {
    const match = label.exec(line)
    if (match === null) continue

    const after = line.slice(match.index + match[0].length).replace(/^\s*[#:%]?\s*/, '')
    const followingLabel = allLabels
      .map((pattern) => after.search(pattern))
      .filter((position) => position >= 0)
    const inline = followingLabel.length > 0 ? after.slice(0, Math.min(...followingLabel)) : after
    const preceding = line.slice(0, match.index).trim()
    const before = allLabels.some((pattern) => pattern.test(preceding)) ? '' : preceding

    // Cards put some labels above the number and some beside it. Never cross another label.
    const candidates = [inline]
    if (!after && !before) candidates.push(lines[index + 1] ?? '')
    candidates.push(before)

    for (const candidate of candidates) {
      const found = numberPattern.exec(candidate.trim())
      if (!found) continue
      const number = parse(found[1])
      if (number !== null) return number
    }
  }
  return null
}

function readArtist(lines: string[]): string | null {
  for (const [index, line] of lines.entries()) {
    const declaration = line.match(/^(.{1,120}?)\s+is your top artist\b/i) ??
      line.match(/^your top artist is\s+(.{1,120})$/i)
    if (declaration) return declaration[1].trim().replace(/\s+\|\s+/g, ' I ')
    const previous = lines[index - 1]
    if (/^is your top artist\b/i.test(line) && previous && previous.length <= 100) return previous
  }

  // The story heading does not identify the artist and the top of the screen contains phone UI.
  if (lines.some((line) => storyHeading.test(line))) return null

  const startOfStats = lines.findIndex((line) => allLabels.some((label) => label.test(line)))
  const cardLines = lines.slice(0, startOfStats < 0 ? Math.min(3, lines.length) : startOfStats)
  const name = cardLines.find(
    (line) => line.length <= 100 &&
      /\p{L}/u.test(line) &&
      !/^my\s+#\s*[1-5]\s+artist\b/i.test(line) &&
      !/\b(?:spotify|wrapped|minutes|top|trading card|your artist)\b/i.test(line),
  )
  return name?.replace(/^#?\d+\s*[·|.)-]?\s+/, '').replace(/\s+\|\s+/g, ' I ') ?? null
}

export function parseCardText(text: string): CardStats {
  const lines = normalizedNumbers(text).split('\n').map((line) => line.trim()).filter(Boolean)
  let percentile = statAfterLabel(lines, percentileLabel, percentileAfterLabel, parsePercentile)
  let rank = statAfterLabel(lines, rankLabel, rankAfterLabel, parseRank)
  for (const [index, labels] of lines.entries()) {
    if (percentile !== null && rank !== null) break
    if (otherLabel.test(labels)) continue
    const percentileIndex = labels.search(percentileLabel)
    const rankIndex = labels.search(rankLabel)
    if (percentileIndex < 0 || rankIndex < 0) continue
    const numbers = lines[index + 1] ?? ''
    const row = percentileIndex < rankIndex
      ? numbers.match(/^([\d.,]+\s*%)\s+([\d,. '’]+)$/)
      : numbers.match(/^([\d., '’]+)\s+([\d.,]+\s*%)$/)
    if (!row) continue
    percentile ??= parsePercentile(row[percentileIndex < rankIndex ? 1 : 2])
    rank ??= parseRank(row[percentileIndex < rankIndex ? 2 : 1])
  }
  if (percentile === null) {
    const sentence = normalizedNumbers(text).match(
      /\btop\s+([0-9.,]+)\s*%\s+(?:global\s+)?(?:fans?|listeners?)\b/i,
    )
    if (sentence) percentile = parsePercentile(sentence[1])
  }
  if (percentile === null && lines.some((line) => percentileLabel.test(line))) {
    const values = lines
      .filter((line) => !otherLabel.test(line))
      .flatMap((line) => line.match(percentageToken) ?? [])
    if (values.length === 1) percentile = parsePercentile(values[0])
  }
  return {
    artistName: readArtist(lines),
    percentile,
    rank,
  }
}

type Crop = [left: number, top: number, right: number, bottom: number]

interface CardLayout {
  artist: Crop
  percentile: Crop
  rank: Crop
}

const shareCard: CardLayout = {
  artist: [0.105, 0.556, 0.765, 0.67],
  percentile: [0.091, 0.731, 0.23, 0.78],
  rank: [0.367, 0.735, 0.66, 0.788],
}

export function findCarouselDivider({ data, width, height }: ImageData, gap: number): number | null {
  const rowOffset = gap * width * 4
  let bestRow = null
  let bestCoverage = 0
  for (let row = gap; row < height - gap; row++) {
    let highlights = 0
    for (let column = 0; column < width; column++) {
      const green = (row * width + column) * 4 + 1
      if (data[green] - Math.max(data[green - rowOffset], data[green + rowOffset]) > 24) highlights++
    }
    if (highlights > bestCoverage) {
      bestCoverage = highlights
      bestRow = row
    }
  }
  return bestCoverage >= width * 0.8 ? bestRow : null
}

function carouselLayout(canvas: HTMLCanvasElement): (CardLayout & { captions: Crop }) | null {
  const { width, height } = canvas
  const ratio = width / height
  if (ratio < 0.42 || ratio > 0.58) return null

  // Anchor to the right half of the divider below the name so cropping follows shifts in the card's position.
  const top = Math.round(height * 0.57)
  const bandWidth = Math.round(width * 0.27)
  const bandHeight = Math.round(height * 0.76) - top
  if (bandWidth === 0 || bandHeight === 0) return null

  const band = canvas.getContext('2d')!.getImageData(
    Math.round(width * 0.49), top, bandWidth, bandHeight,
  )
  const row = findCarouselDivider(band, Math.max(2, Math.round(width * 0.005)))
  if (row === null) return null

  const divider = (top + row) / height
  return {
    artist: [0.132, divider - 0.298 * ratio, 0.775, divider - 0.002 * ratio],
    captions: [0.132, divider + 0.027 * ratio, 0.663, divider + 0.061 * ratio],
    percentile: [0.132, divider + 0.067 * ratio, 0.355, divider + 0.138 * ratio],
    rank: [0.395, divider + 0.067 * ratio, 0.752, divider + 0.138 * ratio],
  }
}

function cardCrop(
  source: HTMLCanvasElement,
  left: number,
  top: number,
  right: number,
  bottom: number,
  contrast = 0.83,
) {
  const crop = document.createElement('canvas')
  const width = Math.round((right - left) * 1941)
  const height = Math.round((bottom - top) * 3450)
  const margin = 20
  crop.width = width + 2 * margin
  crop.height = height + 2 * margin
  const context = crop.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, crop.width, crop.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, left * source.width, top * source.height,
    (right - left) * source.width, (bottom - top) * source.height, margin, margin, width, height)

  const pixels = context.getImageData(margin, margin, width, height)
  const histogram = new Uint32Array(256)
  const luminance = new Uint8Array(width * height)
  for (let pixel = 0; pixel < luminance.length; pixel++) {
    const i = pixel * 4
    const value = Math.round(0.299 * pixels.data[i] + 0.587 * pixels.data[i + 1] + 0.114 * pixels.data[i + 2])
    luminance[pixel] = value
    histogram[value]++
  }

  let remaining = luminance.length * 0.02
  let bright = 255
  while (remaining > histogram[bright] && bright > 0) {
    remaining -= histogram[bright]
    bright--
  }
  const cutoff = bright * contrast
  for (let pixel = 0; pixel < luminance.length; pixel++) {
    const value = luminance[pixel] > cutoff ? 0 : 255
    const i = pixel * 4
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value
  }
  context.putImageData(pixels, margin, margin)
  return crop
}

export type WrappedScan = { kind: 'single'; card: CardStats } | { kind: 'collection'; cards: CardStats[] }

export function readWrappedImage(file: File, signal: AbortSignal, onProgress: (number: number) => void): Promise<WrappedScan> {
  return readImage(file, signal, onProgress, true)
}

export async function readCardImage(file: File, signal: AbortSignal, onProgress: (number: number) => void): Promise<CardStats> {
  const result = await readImage(file, signal, onProgress, false)
  return result.kind === 'single' ? result.card : result.cards[0]
}

async function readImage(
  file: File,
  signal: AbortSignal,
  onProgress: (number: number) => void,
  allowCollection: boolean,
): Promise<WrappedScan> {
  const { createWorker, OEM, PSM } = await import('tesseract.js')
  signal.throwIfAborted()
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  try {
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image decoding unavailable')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  } finally {
    bitmap.close()
  }

  signal.throwIfAborted()
  const base = new URL(`${import.meta.env.BASE_URL}ocr/`, window.location.origin)
  let rejectRead: (reason: Error) => void = () => {}
  const interruption = new Promise<never>((_resolve, reject) => { rejectRead = reject })
  const cancel = () => rejectRead(new DOMException('Image reading cancelled', 'AbortError'))
  signal.addEventListener('abort', cancel, { once: true })
  const timeout = window.setTimeout(() => rejectRead(new Error('Image reading timed out')), 25_000)
  let worker: Worker | undefined
  let finished = false
  let readingCollection = false
  try {
    const start = createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: new URL('worker.min.js', base).href,
      corePath: base.href,
      langPath: new URL('lang', base).href,
      workerBlobURL: false,
      logger: ({ status, progress }) => {
        if (!finished && !readingCollection && status === 'recognizing text') onProgress(allowCollection ? progress * 0.28 : progress)
      },
      errorHandler: (error) => rejectRead(new Error(String(error))),
    }).then(async (started) => {
      if (finished) await started.terminate()
      return started
    })
    const scanner = await Promise.race([start, interruption])
    worker = scanner
    await Promise.race([
      scanner.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT }),
      interruption,
    ])
    const { data } = await Promise.race([scanner.recognize(canvas, {}, { blocks: true }), interruption])
    let parsed = parseCardText(data.text)
    const ratio = canvas.width / canvas.height
    const isStory = ratio >= 0.42 && ratio <= 0.6 && storyHeading.test(data.text)
    const isExport = ratio >= 0.5 && ratio <= 0.62 && exportHeading.test(data.text)
    if (allowCollection && !isStory && !isExport && hasCollectionEvidence(data.text)) {
      readingCollection = true
      const cards = await readArtistCollection(
        canvas, PSM,
        async (image, blocks) => (await Promise.race([scanner.recognize(image, {}, { blocks }), interruption])).data,
        (mode, whitelist = '') => Promise.race([
          scanner.setParameters({ tessedit_pageseg_mode: mode, tessedit_char_whitelist: whitelist }),
          interruption,
        ]),
        { percentile: parsePercentile, rank: parseRank },
        onProgress,
      )
      signal.throwIfAborted()
      // Whole-image OCR cannot safely pair stats with artists when the list is incomplete.
      if (!cards) throw new Error('Could not read the five-artist list')
      return { kind: 'collection', cards }
    }
    const single = (): WrappedScan => ({ kind: 'single', card: parsed })
    const carousel = isStory || isExport ? null : carouselLayout(canvas)
    let layout: CardLayout
    if (isStory) {
      if (parsed.artistName && parsed.percentile !== null && parsed.rank !== null) return single()
      // The labels below the artist move with the story card if the heading or safe area grows.
      const labels = data.blocks?.flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines))
      const rankMark = labels?.find(({ text, bbox }) =>
        text.trimStart().search(rankLabel) === 0 &&
        bbox.x0 > canvas.width * 0.3 && bbox.x0 < canvas.width * 0.57 &&
        bbox.y0 > canvas.height * 0.6 && bbox.y1 < canvas.height * 0.88)
      const captionTop = rankMark ? rankMark.bbox.y0 / canvas.height : 0.763
      const captionBottom = rankMark ? rankMark.bbox.y1 / canvas.height : 0.772
      const rankLeft = rankMark ? rankMark.bbox.x0 / canvas.width : 0.402
      layout = {
        artist: [0.12, captionTop - 0.285 * ratio, 0.8, captionTop - 0.071 * ratio],
        percentile: [0.127, captionBottom + 0.006 * ratio, 0.342, captionBottom + 0.092 * ratio],
        rank: [Math.max(0.34, rankLeft - 0.016), captionBottom + 0.006 * ratio,
          Math.min(0.85, rankLeft + 0.278), captionBottom + 0.092 * ratio],
      }
    } else if (isExport) {
      layout = shareCard
    } else if (carousel) {
      layout = carousel
    } else return single()

    const readCrop = async (crop: Crop, contrast?: number) => {
      const { data } = await Promise.race([scanner.recognize(cardCrop(canvas, ...crop, contrast)), interruption])
      return data.text.trim()
    }
    try {
      await Promise.race([scanner.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE }), interruption])
      if (carousel) {
        const captions = await readCrop(carousel.captions)
        if (!carouselCaptions.test(captions)) return single()
        // Whole-screen text can include the music overlay and neighboring cards.
        parsed = { artistName: null, percentile: null, rank: null }
        await Promise.race([scanner.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK }), interruption])
      }
      if (!isStory || !parsed.artistName) {
        const name = await readCrop(layout.artist)
        if (/\p{L}/u.test(name)) parsed.artistName = name.replace(/\s+\|\s+/g, ' I ').replace(/\s+/g, ' ')
      }
      if (!isStory || parsed.percentile === null || parsed.rank === null) {
        await Promise.race([
          scanner.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: "0123456789.,% '" }),
          interruption,
        ])
        if (!isStory || parsed.percentile === null) {
          const text = await readCrop(layout.percentile)
          if (text.includes('%')) parsed.percentile = parsePercentile(text) ?? parsed.percentile
        }
        if (!isStory || parsed.rank === null) {
          const text = await readCrop(layout.rank, carousel ? undefined : 0.79)
          parsed.rank = parseRank(text) ?? parsed.rank
        }
      }
    } catch {
      // Keep results already read if a supplemental crop fails or runs out of time.
      signal.throwIfAborted()
    }
    return single()
  } finally {
    finished = true
    window.clearTimeout(timeout)
    signal.removeEventListener('abort', cancel)
    await worker?.terminate()
    canvas.width = canvas.height = 1
  }
}
