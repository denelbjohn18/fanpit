import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const tesseract = dirname(require.resolve('tesseract.js/package.json'))
const engineRequire = createRequire(join(tesseract, 'package.json'))
const core = dirname(engineRequire.resolve('tesseract.js-core/package.json'))
const language = dirname(require.resolve('@tesseract.js-data/eng/package.json'))
const target = new URL('../public/ocr/', import.meta.url)
const langTarget = new URL('lang/', target)

await mkdir(langTarget, { recursive: true })
const coreFiles = (await readdir(core)).filter((file) => /-lstm\.wasm\.js$/.test(file))
await Promise.all([
  ...coreFiles.map((file) => copyFile(join(core, file), new URL(file, target))),
  copyFile(join(tesseract, 'dist', 'worker.min.js'), new URL('worker.min.js', target)),
  copyFile(join(language, '4.0.0_best_int', 'eng.traineddata.gz'), new URL('eng.traineddata.gz', langTarget)),
])
