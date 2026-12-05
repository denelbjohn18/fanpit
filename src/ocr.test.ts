import assert from 'node:assert/strict'
import test from 'node:test'
import { findCarouselDivider, parseCardText, parsePercentile, parseRank } from './ocr.ts'

test('reads named fan values independently from the other trading-card stats', () => {
  const text = [
    'Spotify Wrapped',
    'Men I Trust',
    'Top Fan %',
    '0.005%',
    'First Stream',
    'JAN 22',
    'Global Fan # 1,302',
    'Tracks Played 488',
    'Days Listened 223',
    'Listening Power 982',
  ].join('\n')
  assert.deepEqual(parseCardText(text), { artistName: 'Men I Trust', percentile: 0.005, rank: 1302 })
})

test('does not treat an adjacent personal position or score as a missing rank', () => {
  assert.deepEqual(
    parseCardText('Men I Trust\nTOP FAN % 0.1%\nGLOBAL FAN #\nLISTENING POWER 903\n#1 artist'),
    { artistName: 'Men I Trust', percentile: 0.1, rank: null },
  )
})

test('reads a percentile-only top artist summary', () => {
  assert.deepEqual(parseCardText('Twenty One Pilots is your top artist\nYou’re a top 0.005% global fan.'), {
    artistName: 'Twenty One Pilots', percentile: 0.005, rank: null,
  })
})

test('reads the two neighboring export labels and skips the personal top-artist heading', () => {
  assert.deepEqual(
    parseCardText('My #3 Artist\nTaylor Swift\nTOP FAN %    GLOBAL FAN #\n16%     47,664,615'),
    { artistName: 'Taylor Swift', percentile: 16, rank: 47664615 },
  )
})

test('does not infer a story card artist from the phone status bar or song overlay', () => {
  const text = [
    '10:04', 'oll 56+', 'anta - Drake, Future, Molly Santana', 'Your top artist',
    'You spent 1,698 minutes with them, which', 'makes you a top 0.6% global fan.',
    'uture', 'GLOBALFAN #', 'ToP FANS =', 'Next',
  ].join('\n')
  assert.deepEqual(parseCardText(text), { artistName: null, percentile: 0.6, rank: null })
})

test('reads card stat labels when OCR squeezes letters together', () => {
  assert.deepEqual(parseCardText('Future\nTOPFAN %\n0.6%\nGLOBALFAN #\n1,260,919'), {
    artistName: 'Future', percentile: 0.6, rank: 1260919,
  })
})

test('finds the carousel card divider after a vertical shift and ignores shorter white details', () => {
  const width = 20
  const height = 24
  const data = new Uint8ClampedArray(width * height * 4).fill(80)
  const band: ImageData = { width, height, data, colorSpace: 'srgb' }
  const paint = (row: number, columns: number, value: number) => {
    data.fill(value, row * width * 4, (row * width + columns) * 4)
  }
  paint(5, 12, 220)
  assert.equal(findCarouselDivider(band, 2), null)
  paint(11, width, 160)
  assert.equal(findCarouselDivider(band, 2), 11)
  paint(11, width, 80)
  paint(16, width, 160)
  assert.equal(findCarouselDivider(band, 2), 16)
})

test('accepts localized numeric text without coercing unknown or negative values', () => {
  assert.equal(parseRank('#١٬٣٠٢'), 1302)
  assert.equal(parsePercentile('０，００５％'), 0.005)
  assert.equal(parsePercentile('.5%'), 0.5)
  assert.equal(parsePercentile('0%'), null)
  assert.equal(parsePercentile('<0.005%'), null)
  assert.equal(parseRank('3.14'), null)
  assert.equal(parseRank('-2'), null)
})
