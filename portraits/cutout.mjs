import sharp from 'sharp'

const detectionSize = 320
const maskSize = 256
const stickerSize = 256
const borderRadius = 14
const maxPhotoPixels = 5_000_000
const maxReviewedPhotoPixels = 7_000_000
const borderOffsets = []
for (let y = -borderRadius; y <= borderRadius; y++) {
  for (let x = -borderRadius; x <= borderRadius; x++) {
    const distance = Math.hypot(x, y)
    if (distance > borderRadius) continue
    borderOffsets.push([x, y, Math.min(255, Math.round((borderRadius + 0.5 - distance) * 255)),
      Math.max(0, Math.min(255, Math.round((9.5 - distance) * 255)))])
  }
}

function overlap(a, b) {
  const width = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  const height = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  return width * height / (a.w * a.h + b.w * b.h - width * height)
}

async function detect(session, pixels, Tensor) {
  const area = detectionSize ** 2
  const bgr = new Float32Array(area * 3)
  for (let i = 0; i < area; i++) {
    bgr[i] = pixels[3 * i + 2]
    bgr[i + area] = pixels[3 * i + 1]
    bgr[i + 2 * area] = pixels[3 * i]
  }
  const result = await session.run({
    [session.inputNames[0]]: new Tensor('float32', bgr, [1, 3, detectionSize, detectionSize]),
  })
  const faces = []
  for (const stride of [8, 16, 32]) {
    const cells = detectionSize / stride
    const cls = result[`cls_${stride}`].data
    const obj = result[`obj_${stride}`].data
    const box = result[`bbox_${stride}`].data
    const kps = result[`kps_${stride}`].data
    for (let i = 0; i < cells * cells; i++) {
      const score = Math.sqrt(Math.max(0, Math.min(1, cls[i])) * Math.max(0, Math.min(1, obj[i])))
      if (score < 0.72) continue
      const col = i % cells
      const row = Math.floor(i / cells)
      const w = Math.exp(box[i * 4 + 2]) * stride
      const h = Math.exp(box[i * 4 + 3]) * stride
      const x = (col + box[i * 4]) * stride - w / 2
      const y = (row + box[i * 4 + 1]) * stride - h / 2
      const points = Array.from({ length: 5 }, (_, j) => [
        (col + kps[i * 10 + j * 2]) * stride,
        (row + kps[i * 10 + j * 2 + 1]) * stride,
      ])
      faces.push({ x, y, w, h, score, points })
    }
  }
  const unique = []
  for (const face of faces.sort((a, b) => b.score - a.score)) {
    if (!unique.some(other => overlap(face, other) > 0.3)) unique.push(face)
  }
  return unique.length === 1 && unique[0].score >= 0.85 ? unique[0] : null
}

function connectedHead(mask, x, y) {
  const size = maskSize
  const seen = new Uint8Array(size * size)
  const queue = []
  const push = (px, py) => {
    if (px < 0 || py < 0 || px >= size || py >= size) return
    const i = py * size + px
    if (!seen[i] && mask[i]) {
      seen[i] = 1
      queue.push(i)
    }
  }
  push(Math.round(x), Math.round(y))
  for (let i = 0; i < queue.length; i++) {
    const px = queue[i] % size
    const py = Math.floor(queue[i] / size)
    push(px - 1, py)
    push(px + 1, py)
    push(px, py - 1)
    push(px, py + 1)
  }
  return seen
}

async function parseHead(session, rgb, face, Tensor) {
  const input = Float32Array.from(rgb, value => value / 255)
  const result = await session.run({ [session.inputNames[0]]: new Tensor('float32', input, [1, maskSize, maskSize, 3]) })
  return headMask(result[session.outputNames[0]].data, face)
}

export function headMask(logits, face) {
  const area = maskSize ** 2
  const mask = new Uint8Array(area)
  const skin = new Uint8Array(area)
  const [leftEye, rightEye, nose, leftMouth, rightMouth] = face.points
  const mouthX = (leftMouth[0] + rightMouth[0]) / 2
  const mouthY = (leftMouth[1] + rightMouth[1]) / 2
  const eyeX = (leftEye[0] + rightEye[0]) / 2
  const faceCenter = face.x + face.w / 2
  const jawTop = mouthY + face.h * 0.08
  const chinLimit = Math.min(face.y + face.h * 1.17, mouthY + face.h * 0.47)
  if (chinLimit <= jawTop || mouthY <= Math.max(leftEye[1], rightEye[1])) return null
  const mouthLeft = Math.min(leftMouth[0], rightMouth[0]) - face.w * 0.07
  const mouthRight = Math.max(leftMouth[0], rightMouth[0]) + face.w * 0.07
  let mouthPixels = 0
  let mouthAccessories = 0

  for (let i = 0; i < area; i++) {
    const p = i * 6
    const hair = logits[p + 1]
    const faceSkin = logits[p + 3]
    const accessory = logits[p + 5]
    const nonHead = Math.max(logits[p], logits[p + 2], logits[p + 4])
    const y = Math.floor(i / maskSize)
    const x = i % maskSize
    if (x >= mouthLeft && x <= mouthRight && Math.abs(y - mouthY) <= face.h * 0.07) {
      mouthPixels++
      if (accessory > Math.max(nonHead, hair, faceSkin)) mouthAccessories++
    }
    if (y > chinLimit || Math.abs(x - faceCenter) > face.w * 1.2) continue
    // Taper the lower face around the mouth landmarks so a connected segment
    // cannot grow down the neck or across the shoulders.
    const jawDepth = Math.max(0, (y - jawTop) / (chinLimit - jawTop))
    const jawCenter = mouthX + (mouthX - eyeX) * jawDepth
    const insideJaw = jawDepth === 0 || Math.abs(x - jawCenter) <= face.w * 0.75 * Math.sqrt(1 - jawDepth ** 2)
    const skinPixel = insideJaw && faceSkin >= Math.max(nonHead, hair, accessory)
    const fromCenter = Math.abs(x - faceCenter) / face.w
    const hairBottom = face.y + face.h * (1.12 - 0.16 * fromCenter ** 2)
    const hairPixel = y <= hairBottom && hair >= Math.max(nonHead, faceSkin, accessory)
    // Glasses and hats can extend beyond the face box. Accessories below
    // the nose are commonly microphones and cannot stand in for facial skin.
    const headAccessory = fromCenter < 0.73 && y >= face.y - face.h * 0.30 && y <= nose[1] + face.h * 0.035
    const accessoryPixel = headAccessory && accessory >= Math.max(nonHead, hair, faceSkin) && accessory > logits[p] + 1
    skin[i] = Number(skinPixel)
    mask[i] = Number(skinPixel || hairPixel || accessoryPixel)
  }
  if (mouthAccessories > mouthPixels * 0.08) return null
  const head = connectedHead(mask, ...nose)
  let left = maskSize, right = 0, top = maskSize, bottom = 0
  let chin = 0
  let skinCount = 0
  let chinCore = 0
  const chinLeft = Math.ceil(mouthX - face.w * 0.15)
  const chinRight = Math.ceil(mouthX + face.w * 0.15)
  const chinTop = Math.ceil(mouthY + face.h * 0.06)
  const chinBottom = Math.ceil(mouthY + face.h * 0.18)
  for (let i = 0; i < area; i++) {
    if (!head[i]) continue
    const x = i % maskSize
    const y = Math.floor(i / maskSize)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
    if (skin[i] && x >= face.x && x <= face.x + face.w) {
      chin = Math.max(chin, y)
      skinCount++
      if (x >= chinLeft && x < chinRight && y >= chinTop && y < chinBottom) chinCore++
    }
  }
  const covers = ([x, y]) => x >= 0 && x < maskSize - 1 && y >= 0 && y < maskSize - 1 &&
    head[Math.round(y) * maskSize + Math.round(x)] === 1
  const eyes = [leftEye, rightEye]
  const eyeTolerance = face.w * 0.05
  const eyeNearHead = ([x, y]) => covers([x, y]) || covers([x - eyeTolerance, y]) || covers([x + eyeTolerance, y])
  const chinSamples = (chinRight - chinLeft) * (chinBottom - chinTop)
  if (left < 3 || top < 3 || right > maskSize - 4 || bottom > maskSize - 4 ||
      top > face.y + face.h * 0.3 || chin < face.y + face.h * 0.83 ||
      chinCore < chinSamples * 0.75 ||
      skinCount < face.w * face.h * 0.28 || !eyes.some(covers) ||
      !eyes.every(eyeNearHead) || !face.points.slice(2).every(covers)) return null

  return { head, left, top, width: right - left + 1, height: bottom - top + 1 }
}

function paperBorder(alpha) {
  const edge = Buffer.from(alpha)
  const cream = Buffer.from(alpha)
  for (let y = borderRadius; y < stickerSize - borderRadius; y++) {
    for (let x = borderRadius; x < stickerSize - borderRadius; x++) {
      const i = y * stickerSize + x
      if (alpha[i] < 128 ||
          Math.min(alpha[i - 1], alpha[i + 1], alpha[i - stickerSize], alpha[i + stickerSize]) >= 128) continue
      for (const [dx, dy, outer, inner] of borderOffsets) {
        const offset = i + dy * stickerSize + dx
        edge[offset] = Math.max(edge[offset], outer)
        cream[offset] = Math.max(cream[offset], inner)
      }
    }
  }
  const border = Buffer.alloc(alpha.length * 4)
  for (let i = 0; i < edge.length; i++) {
    const coverage = cream[i] / 255
    border[i * 4] = 41 + 214 * coverage
    border[i * 4 + 1] = 39 + 206 * coverage
    border[i * 4 + 2] = 32 + 190 * coverage
    border[i * 4 + 3] = edge[i]
  }
  return border
}

async function sticker(rgb, mask, ratio, anchorX) {
  const { head, left, top, width, height } = mask
  const rgba = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y + top) * maskSize + x + left
      if (!head[src]) continue
      const dst = (y * width + x) * 4
      rgba[dst] = rgb[src * 3]
      rgba[dst + 1] = rgb[src * 3 + 1]
      rgba[dst + 2] = rgb[src * 3 + 2]
      rgba[dst + 3] = 255
    }
  }

  const scale = Math.min(204 / (width * ratio), 198 / height)
  const w = Math.round(width * ratio * scale)
  const h = Math.round(height * scale)
  const x = Math.max(17, Math.min(256 - 17 - w, Math.round(128 - (anchorX - left) / width * w)))
  const y = 221 - h
  const resized = await sharp(rgba, { raw: { width, height, channels: 4 } }).resize(w, h, { fit: 'fill' }).raw().toBuffer()
  const alpha = Buffer.alloc(stickerSize ** 2)
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) alpha[(row + y) * stickerSize + col + x] = resized[(row * w + col) * 4 + 3]
  }

  const image = sharp(paperBorder(alpha), { raw: { width: stickerSize, height: stickerSize, channels: 4 } })
    .composite([{ input: resized, raw: { width: w, height: h, channels: 4 }, left: x, top: y }])
  for (const quality of [88, 74, 60]) {
    const file = await image.clone().webp({ quality }).toBuffer()
    if (file.length <= 32 * 1024) return file
  }
  return null
}

export async function isolateHead(bytes) {
  const original = await sharp(bytes, { limitInputPixels: maxPhotoPixels, animated: false })
    .autoOrient().removeAlpha().toColourspace('srgb')
    .resize(960, 960, { fit: 'inside', withoutEnlargement: true })
    .raw().toBuffer({ resolveWithObject: true }).catch(() => null)
  if (!original) return null
  const { width, height } = original.info
  if (Math.min(width, height) < 160 || Math.max(width / height, height / width) > 2.6) return null
  const image = sharp(original.data, { raw: { width, height, channels: 3 } })
  const [{ Tensor }, { portraitModels }] = await Promise.all([import('onnxruntime-node'), import('./models.mjs')])
  const [detector, segmenter] = await portraitModels()
  const pixels = await image.clone().resize(detectionSize, detectionSize, { fit: 'fill' }).raw().toBuffer()
  const face = await detect(detector, pixels, Tensor)
  if (!face) return null
  const sx = width / detectionSize, sy = height / detectionSize
  const left = Math.max(0, Math.floor((face.x - face.w * 0.85) * sx))
  const top = Math.max(0, Math.floor((face.y - face.h * 0.75) * sy))
  const right = Math.min(width, Math.ceil((face.x + face.w * 1.85) * sx))
  const bottom = Math.min(height, Math.ceil((face.y + face.h * 1.45) * sy))
  const crop = { left, top, width: right - left, height: bottom - top }
  if (face.w * sx < 44 || face.h * sy < 48 || crop.width < 64 || crop.height < 64) return null
  const rgb = await image.clone().extract(crop).resize(maskSize, maskSize, { fit: 'fill' }).raw().toBuffer()
  const mx = sx * maskSize / crop.width, my = sy * maskSize / crop.height
  const offsetX = left * maskSize / crop.width, offsetY = top * maskSize / crop.height
  const mapped = {
    x: face.x * mx - offsetX,
    y: face.y * my - offsetY,
    w: face.w * mx, h: face.h * my,
    points: face.points.map(([x, y]) => [x * mx - offsetX, y * my - offsetY]),
  }
  const head = await parseHead(segmenter, rgb, mapped, Tensor)
  return head ? sticker(rgb, head, crop.width / crop.height, (mapped.points[3][0] + mapped.points[4][0]) / 2) : null
}

export async function renderReviewedHead(bytes, { reference, bounds, outline }) {
  const photo = sharp(bytes, { limitInputPixels: maxReviewedPhotoPixels, animated: false })
  const { width, height } = (await photo.metadata()).autoOrient
  const [referenceWidth, referenceHeight] = reference
  const [x, y, w, h] = bounds
  const left = Math.round(x * width / referenceWidth)
  const top = Math.round(y * height / referenceHeight)
  const right = Math.round((x + w) * width / referenceWidth)
  const bottom = Math.round((y + h) * height / referenceHeight)
  const rgb = await photo.autoOrient().extract({ left, top, width: right - left, height: bottom - top })
    .removeAlpha().toColourspace('srgb').resize(maskSize, maskSize, { fit: 'fill' }).raw().toBuffer()
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${maskSize}" height="${maskSize}"
    viewBox="${bounds.join(' ')}" preserveAspectRatio="none"><path fill="#fff" d="${outline}"/></svg>`)
  const alpha = await sharp(svg).extractChannel('alpha').raw().toBuffer()
  const head = Uint8Array.from(alpha, value => Number(value >= 128))
  return sticker(rgb, { head, left: 0, top: 0, width: maskSize, height: maskSize },
    (right - left) / (bottom - top), maskSize / 2)
}
