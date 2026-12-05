export const MAP_WIDTH = 900
export const MAP_HEIGHT = 610
export const MAIN_ENTRY_LIME = '#d9e66a'

export const STAGE_NAMES = ['Wrapped Main', 'BUDX', 'Daylist Shuffle', 'Jam Radar', 'Greenroom'] as const
export const STAGE_COLORS = ['#ddeb69', '#ac98e7', '#8bcdb9', '#e8a185', '#a6bdd9'] as const
const ink = '#222520'
const paper = '#eee7d3'
const spotifyGreen = '#1ed760'
const displayInk = '#191326'
const lavender = '#bca8ff'
const cyan = '#9df4ff'
const lime = '#d4f46d'
const merchAwning = '#847795'
const foodAwning = '#9d7c59'

type Point = readonly [number, number]
type Painter = CanvasRenderingContext2D

interface Plot {
  points: Point[]
  stage: Point
  sign: Point
  crowd: readonly [number, number, number, number]
  kind: 'headliner' | 'towers' | 'tent' | 'courtyard' | 'deck'
  facing: 1 | -1
}

const plots: Plot[] = [
  { points: [[499, 143], [605, 102], [724, 138], [800, 205], [783, 243], [671, 293], [565, 266], [518, 233]], stage: [645, 177], sign: [653, 220], crowd: [660, 247, 92, 29], kind: 'headliner', facing: -1 },
  { points: [[167, 162], [280, 106], [368, 132], [379, 202], [326, 238], [240, 261], [147, 222]], stage: [239, 172], sign: [224, 211], crowd: [284, 212, 47, 27], kind: 'towers', facing: 1 },
  { points: [[627, 345], [770, 285], [828, 302], [827, 362], [768, 404], [681, 448], [613, 414], [597, 375]], stage: [746, 341], sign: [730, 394], crowd: [690, 390, 55, 28], kind: 'tent', facing: -1 },
  { points: [[381, 217], [447, 183], [513, 199], [552, 248], [508, 282], [443, 290], [382, 263]], stage: [454, 225], sign: [465, 272], crowd: [473, 251, 42, 17], kind: 'courtyard', facing: 1 },
  { points: [[278, 428], [373, 385], [470, 400], [496, 456], [473, 492], [418, 525], [341, 494], [274, 457]], stage: [385, 435], sign: [395, 488], crowd: [392, 470, 60, 22], kind: 'deck', facing: 1 },
]

export const MAP_SIGNS = plots.map(plot => plot.sign)
export const MAP_STAGE_ANCHORS = plots.map(plot => plot.stage)

function poly(ctx: Painter, points: Point[], fill: string | CanvasGradient, stroke?: string, width = 1) {
  ctx.beginPath()
  for (const [i, [x, y]] of points.entries()) {
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = width
    ctx.stroke()
  }
}

function line(ctx: Painter, points: Point[], color: string | CanvasGradient, width = 1) {
  ctx.beginPath()
  for (const [i, [x, y]] of points.entries()) {
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function circle(ctx: Painter, x: number, y: number, radius: number, color: string) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, 2 * Math.PI)
  ctx.fillStyle = color
  ctx.fill()
}

function spectralRings(ctx: Painter, x: number, y: number, radiusX: number, radiusY: number, tilt: number, accent = lime) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(tilt)
  ctx.scale(radiusX, radiusY)
  const rings = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  rings.addColorStop(.43, '#16112000')
  rings.addColorStop(.55, '#372155')
  rings.addColorStop(.64, accent)
  rings.addColorStop(.71, cyan)
  rings.addColorStop(.79, '#8d60f1')
  rings.addColorStop(.87, '#241b3a')
  rings.addColorStop(.93, lavender)
  rings.addColorStop(1, '#49327500')
  ctx.fillStyle = rings
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

function foil(ctx: Painter, from: Point, to: Point, accent = lime) {
  const shine = ctx.createLinearGradient(...from, ...to)
  shine.addColorStop(0, '#7060bb')
  shine.addColorStop(.22, '#f9e7ff')
  shine.addColorStop(.35, cyan)
  shine.addColorStop(.53, '#fffbef')
  shine.addColorStop(.68, accent)
  shine.addColorStop(.83, '#ffadab')
  shine.addColorStop(1, '#9177e5')
  return shine
}

function lettering(ctx: Painter, text: string, x: number, y: number, size: number, color: string, maxWidth: number) {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.font = `900 ${size}px "Barlow Condensed", sans-serif`
  ctx.fillText(text, x, y, maxWidth)
}

function glint(ctx: Painter, x: number, y: number, size: number, color: string) {
  line(ctx, [[x - size, y], [x + size, y]], color, .6)
  line(ctx, [[x, y - size], [x, y + size]], color, .6)
}

function printGrain(ctx: Painter) {
  for (let y = -55; y <= -10; y += 2) {
    for (let x = -51 + (y % 4); x < 49; x += 3) {
      ctx.fillStyle = ((x * 19 + y * 37) & 8) ? '#ddd2ff26' : '#120e2938'
      ctx.fillRect(x, y, .9, .75)
    }
  }
}

function foilPack(ctx: Painter) {
  spectralRings(ctx, -5, -51, 60, 29, .18, '#de82d7')
  ctx.save()
  ctx.translate(-3, -32)
  ctx.rotate(-.07)
  const sleeve: Point[] = [[-39, -11], [37, -12], [36, 15], [-39, 15]]
  poly(ctx, sleeve, foil(ctx, [-39, 13], [38, -17]), '#242033')
  line(ctx, [[-38, -9], [-32, 1], [-38, 14]], '#534876', .8)
  line(ctx, [[36, -10], [31, 1], [35, 14]], '#564a81', .8)
  for (let x = -38; x < 36; x += 3) line(ctx, [[x, 15], [x + 1.3, 12.5]], '#564a81', .55)
  line(ctx, [[-30, -14], [17, -14], [32, -17], [39, -21]], '#d3caff', 2.6)
  for (let x = -28; x <= 15; x += 3) circle(ctx, x, -14, .55, displayInk)
  lettering(ctx, 'YOUR LINEUP', -1, -1, 13, displayInk, 62)
  lettering(ctx, 'ARTIST CARD PACK', -1, 8, 5.3, '#37304b', 59)
  glint(ctx, 34, -12, 3, '#fff3f6')
  ctx.restore()
}

function cardStack(ctx: Painter) {
  spectralRings(ctx, 33, -48, 49, 42, -.5, '#ffaaa0')
  for (const [x, angle, color] of [[13, .24, '#d9a2fa'], [-19, -.22, cyan], [-4, -.035, lime]] as const) {
    ctx.save()
    ctx.translate(x, -31)
    ctx.rotate(angle)
    poly(ctx, [[-21, -14], [18, -14], [21, -11], [21, 17], [-21, 17]], '#262033', color, 1)
    line(ctx, [[-18, -11], [-18, 13]], foil(ctx, [-21, -15], [-17, 18], color), 2)
    if (x === -4) {
      ctx.strokeStyle = '#aa8cee54'
      ctx.lineWidth = .45
      for (const radius of [6, 9, 12, 15]) {
        ctx.beginPath()
        ctx.ellipse(2, 1, radius, radius * .65, -.35, 0, 2 * Math.PI)
        ctx.stroke()
      }
      lettering(ctx, 'TOP', 1, -5, 10.5, lavender, 30)
      lettering(ctx, 'ARTISTS', 1, 4, 10.5, '#ebdefb', 31)
      glint(ctx, 18, -12, 3, '#fff3f6')
    }
    ctx.restore()
  }
}

function wrappedBillboard(ctx: Painter, x: number, y: number, scale: number, art: 'pack' | 'iris' | 'cards') {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  poly(ctx, [[-46, -1], [43, -11], [56, -5], [-29, 12]], '#30352541')
  for (const post of [-33, 31]) {
    const base = post * -.16
    poly(ctx, [[post, base - 19], [post + 5, base - 20], [post + 5, base + 2], [post, base + 4]], '#5f654e', ink)
    line(ctx, [[post + 1, base - 13], [post + 1, base + 1]], '#d5cfac')
  }
  ctx.transform(1, -.16, 0, 1, 0, 0)
  poly(ctx, [[-52, -56], [49, -56], [55, -52], [55, -11], [49, -7], [-52, -7]], '#44483a', ink, 1.5)
  const front: Point[] = [[-52, -56], [49, -56], [49, -10], [-52, -10]]
  ctx.save()
  poly(ctx, front, displayInk, ink, 1.5)
  ctx.clip()
  if (art === 'pack') {
    foilPack(ctx)
  } else if (art === 'iris') {
    spectralRings(ctx, -1, -32, 60, 26, -.1)
    lettering(ctx, 'SPOTIFY WRAPPED', -1, -49, 6, cyan, 76)
    lettering(ctx, '2026', -1, -31, 29, '#fff2d2', 62)
    lettering(ctx, 'FIVE STAGES. ONE LINEUP.', -1, -15.5, 5.5, lime, 77)
    glint(ctx, 40, -16.5, 2, '#fff2d2')
  } else {
    cardStack(ctx)
  }
  printGrain(ctx)
  ctx.restore()
  ctx.restore()
}

function dotField(ctx: Painter, points: Point[]) {
  ctx.save()
  poly(ctx, points, 'transparent')
  ctx.clip()
  ctx.fillStyle = '#1c231c20'
  for (let y = 72; y < 560; y += 6) {
    for (let x = 75 + (y % 4); x < 845; x += 6) ctx.fillRect(x, y, 1.25, 1)
  }
  ctx.restore()
}

function speaker(ctx: Painter, x: number, y: number) {
  poly(ctx, [[x, y - 20], [x + 9, y - 23], [x + 9, y - 3], [x, y]], '#282922', ink)
  circle(ctx, x + 4, y - 8, 2, '#a09a7b')
}

function stageFascia(ctx: Painter, text: string, x: number, y: number, slope: number, facing: number, width: number) {
  ctx.save()
  ctx.transform(1, slope, 0, 1, x, y)
  ctx.scale(facing, 1)
  lettering(ctx, text.toUpperCase(), 0, 0, 7, '#f6eedc', width)
  ctx.restore()
}

function stageDeck(ctx: Painter, width: number, depth: number, title: string, facing: number) {
  poly(ctx, [[-width, 7], [width - depth, -12], [width, 4], [-width + depth, 25]], '#ede2c5', ink, 1.5)
  poly(ctx, [[-width, 7], [-width + depth, 25], [width, 4], [width, 12], [-width + depth, 33], [-width, 15]], '#4d4c3c', ink, 1.5)
  stageFascia(ctx, title, depth / 2, 19, -21 / (width * 2 - depth), facing, width * 2 - depth - 12)
}

function ledScreen(ctx: Painter, screen: Point[], iris: readonly [number, number, number, number, number], color: string, live: boolean) {
  ctx.save()
  poly(ctx, screen, displayInk, ink, 1.5)
  ctx.clip()
  ctx.globalAlpha = live ? 1 : .28
  spectralRings(ctx, ...iris, color)
  ctx.globalAlpha = 1
  for (let y = -48; y <= 1; y += 2) line(ctx, [[-46, y], [27, y]], '#13102057', .6)
  ctx.restore()
}

function stage(ctx: Painter, plot: Plot, title: string, color: string, live: boolean) {
  ctx.save()
  ctx.translate(...plot.stage)
  ctx.scale(plot.facing, 1)
  const light = live ? color : '#969086'
  if (plot.kind === 'towers') {
    stageDeck(ctx, 47, 21, title, plot.facing)
    poly(ctx, [[-38, 4], [-37, -22], [36, -41], [36, -10]], '#44483a', ink, 2)
    ledScreen(ctx, [[-27, -18], [23, -31], [23, -13], [-27, 0]], [12, 1, 53, 35, -.45], color, live)
    for (const [x, y] of [[-47, 6], [33, -8]]) {
      poly(ctx, [[x, y], [x, y - 59], [x + 10, y - 61], [x + 10, y - 3]], '#cabf9d', ink, 1.5)
      for (let offset = 11; offset <= 55; offset += 10) line(ctx, [[x + 1, y - offset], [x + 9, y - offset + 6], [x + 1, y - offset + 10]], '#535343')
      poly(ctx, [[x - 2, y - 58], [x - 1, y - 68], [x + 12, y - 70], [x + 13, y - 61]], '#36392c', ink)
      circle(ctx, x + 5, y - 65, 2, light)
    }
    speaker(ctx, 22, -2)
  } else if (plot.kind === 'tent') {
    stageDeck(ctx, 50, 20, title, plot.facing)
    poly(ctx, [[-49, -19], [-5, -64], [52, -22], [20, -5]], '#363c31', ink, 1.5)
    poly(ctx, [[-5, -64], [20, -5], [52, -22], [25, -57]], '#797657', ink, 1.5)
    poly(ctx, [[-49, -19], [-5, -64], [-14, -14]], live ? foil(ctx, [-50, -18], [-9, -50], color) : light, ink)
    line(ctx, [[-45, -20], [-14, -15]], light, 1.6)
    line(ctx, [[-5, -64], [-5, -84]], '#3a3d31', 1.6)
    poly(ctx, [[-5, -84], [16, -79], [-5, -74]], spotifyGreen, ink)
    line(ctx, [[-41, -19], [-41, 7]], '#e2d6b5', 2)
    line(ctx, [[39, -19], [39, 9]], '#e2d6b5', 2)
    speaker(ctx, -30, 9)
    speaker(ctx, 25, 13)
  } else if (plot.kind === 'courtyard') {
    stageDeck(ctx, 31, 16, title, plot.facing)
    ctx.beginPath()
    ctx.ellipse(1, -21, 28, 18, -0.23, Math.PI, 2 * Math.PI)
    ctx.strokeStyle = ink
    ctx.lineWidth = 7
    ctx.stroke()
    ctx.strokeStyle = live ? foil(ctx, [-30, -23], [29, -24], '#f89b91') : '#9a8394'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(1, -19.5, 25, 16, -0.23, Math.PI, 2 * Math.PI)
    ctx.strokeStyle = live ? '#e8ccff' : '#4b4650'
    ctx.lineWidth = .6
    ctx.stroke()
    line(ctx, [[-27, -15], [-27, 6]], ink, 3)
    line(ctx, [[28, -28], [28, 0]], ink, 3)
    speaker(ctx, -23, 8)
    speaker(ctx, 21, 6)
  } else if (plot.kind === 'deck') {
    stageDeck(ctx, 42, 21, title, plot.facing)
    line(ctx, [[-41, 5], [-41, -25], [22, -43], [52, -31], [52, 2]], '#393d32', 3)
    line(ctx, [[-31, -20], [-9, -21], [11, -32], [34, -31], [48, -30]], live ? foil(ctx, [-32, -22], [50, -32], color) : '#69634d', 1.2)
    for (const [x, y] of [[-31, -20], [-16, -21], [-1, -25], [12, -32], [28, -31], [42, -31]]) circle(ctx, x, y, 2, light)
    poly(ctx, [[-14, 3], [6, -3], [18, 3], [-3, 10]], '#525445', ink)
    speaker(ctx, -38, 10)
    speaker(ctx, 31, 4)
  } else {
    ctx.scale(1.17, 1.02)
    poly(ctx, [[-60, 9], [35, -5], [75, 15], [75, 22], [-10, 49], [-60, 25]], '#2527214d')
    poly(ctx, [[-61, 4], [25, -13], [64, 5], [-26, 27]], '#f4efda', ink, 2)
    poly(ctx, [[-26, 27], [64, 5], [64, 12], [-26, 34]], '#45443a', ink)
    poly(ctx, [[-61, 4], [-26, 27], [-26, 34], [-61, 11]], '#77765f', ink)
    poly(ctx, [[-55, -40], [25, -58], [25, -12], [-55, 5]], '#353831', ink, 2)
    poly(ctx, [[25, -58], [59, -40], [59, 5], [25, -12]], '#5b5c4b', ink, 2)
    ledScreen(ctx, [[-43, -34], [11, -46], [11, -16], [-43, -3]], [-44, -29, 54, 30, -.13], color, live)
    for (const tx of [-56, 21]) {
      poly(ctx, [[tx, -40], [tx + 6, -42], [tx + 6, 1], [tx, 3]], '#f0ead5', ink)
      for (let dy = -37; dy < 0; dy += 8) line(ctx, [[tx + 1, dy], [tx + 5, dy + 5]], ink)
    }
    poly(ctx, [[-57, -43], [24, -62], [61, -43], [-20, -23]], '#323831', ink, 2)
    poly(ctx, [[-57, -43], [-20, -23], [-20, -17], [-57, -37]], '#181a16', ink)
    poly(ctx, [[-20, -23], [61, -43], [61, -37], [-20, -17]], '#e8e3cd', ink)
    for (let dx = -12; dx < 54; dx += 11) {
      const dy = -17 - dx * 0.24
      line(ctx, [[dx, dy], [dx + 4, dy - 5]], ink)
    }
    for (const tx of [-48, 39, 49]) {
      poly(ctx, [[tx, -16], [tx + 8, -18], [tx + 8, 3], [tx, 5]], '#1c1d19', ink)
      circle(ctx, tx + 4, -6, 2, '#686657')
    }
    line(ctx, [[-26, 34], [-17, 39], [13, 31]], '#e1dac5', 2)
    stageFascia(ctx, title, 19, 20, -22 / 90, plot.facing, 71)
    for (const [x, y] of [[-62, -26], [61, -25]]) {
      poly(ctx, [[x - 7, y], [x + 5, y - 4], [x + 5, y + 22], [x - 7, y + 25]], '#353626', ink, 1.25)
      line(ctx, [[x - 4, y + 5], [x + 2, y + 3]], light, 2)
      line(ctx, [[x - 4, y + 10], [x + 2, y + 8]], light, 2)
    }
  }
  ctx.restore()
}

function booth(ctx: Painter, x: number, y: number, color: string, round: boolean) {
  ctx.save()
  ctx.translate(x, y)
  if (round) {
    line(ctx, [[0, -12], [0, 7]], ink, 2)
    poly(ctx, [[-10, -11], [0, -19], [11, -10], [0, -7]], color, ink)
    line(ctx, [[-7, -10], [0, -16], [7, -10]], paper)
  } else {
    poly(ctx, [[-12, -12], [0, -7], [0, 7], [-12, 1]], '#625e49', ink)
    poly(ctx, [[0, -7], [15, -13], [15, 1], [0, 7]], '#eeead7', ink)
    poly(ctx, [[-12, -12], [4, -18], [15, -13], [0, -7]], color, ink)
    line(ctx, [[5, -3], [11, -5]], ink, 2)
  }
  ctx.restore()
}

function stall(ctx: Painter, x: number, y: number, canvas: string) {
  ctx.save()
  ctx.translate(x, y)
  poly(ctx, [[-13, -12], [11, -20], [29, -11], [27, 6], [5, 15], [-13, 5]], '#b6ac89', ink)
  poly(ctx, [[4, -5], [29, -11], [28, 3], [5, 11]], '#454839', ink)
  poly(ctx, [[-15, -15], [10, -24], [30, -15], [4, -6]], canvas, ink)
  for (let i = 0; i < 3; i++) line(ctx, [[-11 + i * 8, -16 - i * 3], [9 + i * 8, -8 - i * 3]], '#e5d9b2', 2)
  line(ctx, [[5, 8], [29, 1]], '#eee3c5', 2)
  ctx.restore()
}

function waterStation(ctx: Painter, x: number, y: number) {
  booth(ctx, x, y, '#619498', false)
  ctx.save()
  ctx.translate(x + 2, y - 11.5)
  ctx.beginPath()
  ctx.moveTo(0, -4)
  ctx.quadraticCurveTo(6, 1, 0, 2)
  ctx.quadraticCurveTo(-5, 1.5, 0, -4)
  ctx.fillStyle = '#dff8ec'
  ctx.fill()
  ctx.restore()
}

function heinekenHouse(ctx: Painter, x: number, y: number) {
  stall(ctx, x, y, '#397957')
  ctx.save()
  ctx.translate(x, y)
  poly(ctx, [[6, -5], [26, -10], [26, 1], [6, 7]], '#224735')
  const star: Point[] = []
  for (let point = 0; point < 10; point++) {
    const angle = -.5 * Math.PI + point * Math.PI / 5
    const radius = point % 2 === 0 ? 4.3 : 1.8
    star.push([16 + radius * Math.cos(angle), -1 + radius * Math.sin(angle)])
  }
  poly(ctx, star, '#fd675d')
  ctx.restore()
}

function mainEntry(ctx: Painter, x: number, y: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(.44)
  for (const pole of [-37, 35]) line(ctx, [[pole, 4], [pole, 12]], '#464538', 2)
  poly(ctx, [[-43, -8], [40, -8], [40, 8], [-43, 8]], MAIN_ENTRY_LIME, ink, 1.6)
  line(ctx, [[-41, -7], [38, -7]], foil(ctx, [-43, -8], [40, -8]), 1)
  lettering(ctx, 'MAIN ENTRY', -1, 0, 10, ink, 64)
  ctx.restore()
}

function areaName(ctx: Painter, text: string, x: number, y: number) {
  ctx.save()
  ctx.font = '800 10px "Barlow Condensed", sans-serif'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#585541'
  ctx.fillText(text, x, y)
  ctx.restore()
}

function gathering(ctx: Painter, bounds: Plot['crowd'], count: number) {
  const [x, y, width, height] = bounds
  const shirts = ['#59644a', '#383c31', '#f3e7c8', '#965b48', '#686082']
  // Stable pattern so brief canvas redraws do not reshuffle the festival.
  const unit = (i: number, salt: number) => ((Math.imul(i + 1, 11939 + salt * 9301) >>> 3) % 1021) / 1021
  for (let i = 0; i < count; i++) {
    const angle = i * 2.39996
    const radius = Math.sqrt(unit(i, 3))
    const px = x + Math.cos(angle) * radius * width
    const py = y + Math.sin(angle) * radius * height
    ctx.fillStyle = '#2e2e2220'
    ctx.fillRect(px, py + 1, 3, 1)
    line(ctx, [[px, py - 1], [px, py + 1.6]], shirts[i % shirts.length], 2)
    circle(ctx, px, py - 2, .9, '#504637')
  }
}

function meetingPoint(ctx: Painter, x: number, y: number) {
  ctx.save()
  ctx.translate(x, y)
  poly(ctx, [[-21, 2], [2, -8], [28, 4], [4, 14]], '#bfb695', '#6d6751')
  line(ctx, [[-6, 4], [1, -32], [10, 0]], '#605c43', 3)
  ctx.beginPath()
  ctx.ellipse(0, -23, 20, 12, -0.65, 0, 2 * Math.PI)
  ctx.strokeStyle = '#363b30'
  ctx.lineWidth = 6
  ctx.stroke()
  ctx.strokeStyle = '#d5a96d'
  ctx.lineWidth = 2.5
  ctx.stroke()
  circle(ctx, 0, -23, 3, '#554033')
  ctx.restore()
}

function queueRail(ctx: Painter, points: Point[]) {
  line(ctx, points, '#726d54', 1.25)
  for (const [x, y] of points) line(ctx, [[x, y - 2], [x, y + 2]], '#575441', 1.2)
}

function tree(ctx: Painter, x: number, y: number, scale: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  poly(ctx, [[-7, 3], [7, 1], [16, 6], [3, 11]], '#181b144f')
  line(ctx, [[0, -6], [0, 8]], '#3d362a', 2)
  poly(ctx, [[-10, -5], [-11, -13], [-4, -21], [7, -20], [12, -14], [10, -7], [3, -3]], '#465b3b', ink)
  poly(ctx, [[-10, -13], [-4, -21], [7, -20], [0, -14], [1, -7]], '#82935c')
  ctx.restore()
}

function arrow(ctx: Painter, x: number, y: number, angle: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  line(ctx, [[-10, 0], [9, 0], [4, -5]], '#292d24', 2)
  line(ctx, [[9, 0], [4, 5]], '#292d24', 2)
  ctx.restore()
}

// The festival extends beyond the five stage plots. Paint the surrounding
// park in the same coordinates as the stages so paths line up at every zoom.
export function makeParkTexture(ctx: Painter) {
  const tile = document.createElement('canvas')
  tile.width = 360
  tile.height = 240
  const pen = tile.getContext('2d')!
  pen.fillStyle = '#bdc09c'
  pen.fillRect(0, 0, tile.width, tile.height)
  pen.fillStyle = '#69755045'
  for (let y = 2; y < tile.height; y += 6) {
    for (let x = (y % 12) / 2; x < tile.width; x += 6) pen.fillRect(x, y, 0.95, 0.85)
  }
  for (const [x, y] of [[25, 83], [174, 48], [284, 154], [94, 190], [185, 219], [325, 24]]) {
    line(pen, [[x - 3, y], [x, y + 2], [x + 3, y - 2]], '#86936c', 0.9)
    line(pen, [[x + 5, y + 4], [x + 8, y + 2]], '#939c78', 0.8)
  }
  return ctx.createPattern(tile, 'repeat')!
}

export function drawPark(ctx: Painter, texture: CanvasPattern, x: number, y: number, width: number, height: number) {
  ctx.fillStyle = texture
  ctx.fillRect(x, y, width, height)
  // These two access roads enter the concourse at its existing gates.
  ctx.lineJoin = 'round'
  for (const road of [
    [[-3000, 2100], [26, 558], [123, 509], [183, 431], [245, 366]],
    [[800, 273], [892, 238], [963, 164], [2700, -710]],
  ] as Point[][]) {
    line(ctx, road, '#9c977e', 39)
    line(ctx, road, '#e0d8bb', 36)
    line(ctx, road, '#f1e7c9', 1.2)
  }
  // Small groves and picnic lawns carry the illustration past every edge.
  for (let row = Math.floor(y / 280); row <= Math.floor((y + height) / 280); row++) {
    for (let col = Math.floor(x / 410); col <= Math.floor((x + width) / 410); col++) {
      const gx = col * 410 + (row % 2 === 0 ? 68 : 192)
      const gy = row * 280 + 83
      poly(ctx, [[gx - 36, gy + 1], [gx + 6, gy - 19], [gx + 47, gy - 7], [gx + 19, gy + 12], [gx - 11, gy + 15]], '#a6af86')
      tree(ctx, gx - 13, gy, 0.75)
      tree(ctx, gx + 18, gy - 3, 0.62)
    }
  }
  for (const [tx, ty, s] of [[134, 76, .9], [156, 84, .63], [721, 43, .84], [744, 45, .62], [67, 447, .76], [802, 504, .88], [825, 493, .7], [624, 592, .84]]) tree(ctx, tx, ty, s)
  queueRail(ctx, [[106, 476], [89, 492], [66, 506], [43, 519]])
  queueRail(ctx, [[839, 242], [867, 230], [888, 219], [900, 207]])
}

export function drawVenue(ctx: Painter, active: boolean[]) {

  const ground: Point[] = [[67, 302], [148, 139], [301, 64], [390, 92], [453, 130], [597, 83], [697, 106], [768, 150], [840, 223], [858, 297], [842, 386], [746, 438], [680, 474], [569, 533], [537, 560], [455, 577], [357, 534], [240, 471], [82, 391]]
  poly(ctx, ground, '#c9c3a7', '#99977b', 1.2)
  ctx.save()
  poly(ctx, ground, 'transparent')
  ctx.clip()
  for (let i = 0; i < ground.length; i++) {
    const [x, y] = ground[i]
    const [x2, y2] = ground[(i + 1) % ground.length]
    const segments = Math.max(1, Math.floor(Math.hypot(x2 - x, y2 - y) / 14))
    for (let n = 1; n < segments; n++) {
      const f = n / segments
      circle(ctx, x + (x2 - x) * f, y + (y2 - y) * f, 1.3, '#33352b')
    }
  }
  ctx.restore()

  const concourse: Point[] = [[183, 431], [245, 366], [303, 318], [373, 303], [497, 313], [571, 321], [620, 312], [724, 286], [814, 260]]
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  line(ctx, concourse, '#aaa183', 38)
  line(ctx, concourse, '#e4dbc0', 34)
  for (const branch of [
    [[303, 318], [283, 284], [286, 254]],
    [[460, 314], [459, 274]],
    [[375, 308], [403, 350], [391, 394]],
    [[578, 319], [553, 275], [549, 237]],
    [[611, 318], [636, 369]],
    [[650, 307], [651, 274]],
  ] as Point[][]) {
    line(ctx, branch, '#aca488', 21)
    line(ctx, branch, '#ded4b5', 18)
  }
  ctx.restore()

  const plotColors = ['#aaa789', '#a5a287', '#b4a589', '#b0a889', '#a8a88a']
  for (const [index, plot] of plots.entries()) {
    const hue = STAGE_COLORS[index]
    poly(ctx, plot.points.map(([x, y]) => [x, y + 5]), '#73715a', ink)
    poly(ctx, plot.points, plotColors[index], ink, 1.5)
    dotField(ctx, plot.points)
    if (active[index]) {
      const [first, second, third] = plot.points
      line(ctx, [first, second, third], hue, 2)
      gathering(ctx, plot.crowd, index === 0 ? 84 : 40)
    }
    stage(ctx, plot, STAGE_NAMES[index], hue, active[index])
  }

  poly(ctx, [[481, 365], [516, 333], [563, 335], [592, 359], [568, 385], [514, 393]], '#dcd2b3', '#a3997a')
  meetingPoint(ctx, 541, 361)
  areaName(ctx, 'MEET HERE', 542, 384)
  for (const [x, y, color] of [[178, 327, '#b87c59'], [198, 311, '#6e8066'], [225, 292, '#9d7c59'], [249, 277, merchAwning]] as const) stall(ctx, x, y, color)
  areaName(ctx, 'MERCH ROW', 201, 354)
  for (const [x, y, color] of [[551, 459, foodAwning], [574, 478, '#687d66'], [600, 463, '#a76d55'], [624, 444, '#807398']] as const) stall(ctx, x, y, color)
  heinekenHouse(ctx, 650, 449)
  areaName(ctx, 'FOOD LANE', 596, 499)
  for (const [x, y] of [[641, 474], [619, 481], [640, 458], [668, 458], [529, 482]]) booth(ctx, x, y, '#d1b980', true)
  for (const [x, y] of [[141, 363], [151, 371], [161, 376], [540, 402], [554, 409], [570, 416], [769, 181]]) waterStation(ctx, x, y)
  areaName(ctx, 'WATER', 555, 437)
  for (const rails of [
    [[155, 388], [167, 393], [182, 402], [196, 388], [185, 381], [175, 377]],
    [[173, 394], [186, 401], [200, 410], [213, 396], [203, 390], [194, 384]],
    [[716, 271], [736, 262], [751, 254]],
    [[743, 273], [755, 266], [769, 257]],
    [[520, 218], [528, 225], [535, 233]],
  ] as Point[][]) queueRail(ctx, rails)
  for (const area of [[248, 333, 42, 18], [341, 313, 24, 8], [510, 320, 42, 8], [765, 277, 27, 9], [598, 482, 54, 15]] as const) gathering(ctx, area, 20)
  for (const [x,y,a] of [[241, 369,-.83],[304, 329,-.47],[381, 312,.1],[575, 321,-.05],[644, 305,-.24],[807, 262,-.26],[402, 364,1.62],[563, 293,-2.1]]) arrow(ctx, x, y, a)
  for (const [x,y,s] of [[105,288,.7],[122,272,.95],[140,252,.65],[146,155,.8],[166,144,.88],[299,85,.75],[321,89,.9],[407,126,.85],[427,133,.65],[582,98,.85],[743,144,.9],[771,180,.72],[826,225,.9],[837,273,.82],[810,390,.67],[789,402,.9],[770,415,.7],[718,445,.72],[678,456,1],[631,494,.85],[588,521,.8],[495,559,.83],[250,455,.63],[226,448,.82],[111,385,.9],[87,364,.65],[496,370,.7],[347,372,.84],[365,363,.62],[367,288,.78],[241,257,.79],[508,400,.92],[531,487,.95],[676,468,.76]]) tree(ctx, x, y, s)

  wrappedBillboard(ctx, 96, 449, .94, 'pack')
  wrappedBillboard(ctx, 436, 177, 1.1, 'iris')
  wrappedBillboard(ctx, 824, 248, .83, 'cards')
  mainEntry(ctx, 192, 437)
  areaName(ctx, 'HEINEKEN HOUSE', 690, 480)

  line(ctx, [[30, 548], [30, 519], [25, 527]], ink, 1.4)
  line(ctx, [[30, 519], [35, 527]], ink, 1.4)
  ctx.fillStyle = ink
  ctx.font = '700 12px "Barlow Condensed", sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('N', 30, 514)
  line(ctx, [[30, 564], [30, 560], [72, 560], [72, 564]], ink)
  ctx.fillText('GROUNDS', 50, 579)
}
