import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { InferenceSession } from 'onnxruntime-node'

const models = [
  ['yunet-2026may', 'https://media.githubusercontent.com/media/opencv/opencv_zoo/47534e27c9851bb1128ccc0102f1145e27f23f98/models/face_detection_yunet/face_detection_yunet_2026may.onnx',
    'ebafce4e3c118d6554634be5c27ab333b4c047a9a8c3faf1d7cf93101c22f0f0'],
  ['selfie-multiclass-256', 'https://huggingface.co/senty-au/selfie_multiclass_256x256-ONNX/resolve/6db8421a7150ac20558f2c24675078eb3a1a04d0/onnx/model.onnx',
    '35ec1ecd9ee7f85073c99c00020b7f6751b69506eeacf683bc8665f6117f85b0'],
]
const folder = process.env.PORTRAIT_MODEL_DIR || join(tmpdir(), 'fanpit-portrait-models')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
let cached

async function load([name, url, checksum]) {
  const file = join(folder, name + '.onnx')
  let bytes = await readFile(file).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  if (!bytes || hash(bytes) !== checksum) {
    const response = await fetch(url, { signal: AbortSignal.timeout(25_000) })
    if (!response.ok) throw new Error('Portrait model download failed')
    bytes = Buffer.from(await response.arrayBuffer())
    if (hash(bytes) !== checksum) throw new Error('Portrait model checksum mismatch')
    const temp = file + '.' + crypto.randomUUID()
    try {
      await writeFile(temp, bytes)
      await rename(temp, file)
    } finally {
      await rm(temp, { force: true })
    }
  }
  return InferenceSession.create(bytes, { intraOpNumThreads: 1, interOpNumThreads: 1 })
}

export function portraitModels() {
  return cached ??= mkdir(folder, { recursive: true })
    .then(() => Promise.all(models.map(load)))
    .catch(error => {
      cached = undefined
      throw error
    })
}
