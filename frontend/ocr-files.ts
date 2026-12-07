// Serves the text-recognition files from our own site instead of a CDN:
// under /ocr/ while developing, and copied into the build.

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Plugin } from 'vite'

const require = createRequire(import.meta.url)

function packageDir(name: string): string {
  return dirname(require.resolve(`${name}/package.json`))
}

/** Served path below /ocr/, and the file in node_modules. */
export function ocrFiles(): Record<string, string> {
  const tesseract = packageDir('tesseract.js')
  // tesseract.js-core is a dependency of tesseract.js, not of the website.
  const core = dirname(createRequire(join(tesseract, 'package.json')).resolve('tesseract.js-core/package.json'))
  const deu = packageDir('@tesseract.js-data/deu')

  const files: Record<string, string> = {
    'worker.min.js': join(tesseract, 'dist', 'worker.min.js'),
    // The smaller, integer version of the best German model.
    'lang/deu.traineddata.gz': join(deu, '4.0.0_best_int', 'deu.traineddata.gz'),
  }
  // Tesseract picks one of these depending on what the browser supports.
  for (const variant of ['', '-simd', '-relaxedsimd']) {
    const name = `tesseract-core${variant}-lstm.wasm.js`
    files[`core/${name}`] = join(core, name)
  }
  return files
}

const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.gz': 'application/octet-stream',
}

export function ocrFilesPlugin(): Plugin {
  const files = ocrFiles()

  return {
    name: 'ocr-files',
    configureServer(server) {
      server.middlewares.use('/ocr/', (request, response, next) => {
        const path = (request.url ?? '').split('?')[0]?.replace(/^\//, '') ?? ''
        const file = files[path]
        if (!file) return next()
        response.setHeader('Content-Type', TYPES[path.slice(path.lastIndexOf('.'))] ?? 'application/octet-stream')
        response.end(readFileSync(file))
      })
    },
    generateBundle() {
      for (const [path, file] of Object.entries(files)) {
        this.emitFile({ type: 'asset', fileName: `ocr/${path}`, source: readFileSync(file) })
      }
    },
  }
}
