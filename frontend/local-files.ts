// Serves the files that text recognition and PDF reading load at run time
// from our own site instead of a CDN, and the sample letters: while developing,
// and copied into the build.

import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { samplePath, SAMPLES } from './src/samples.ts'

const require = createRequire(import.meta.url)
const LETTERS_DIR = fileURLToPath(new URL('../data/synthetic-letters', import.meta.url))

function packageDir(name: string, from = require): string {
  return dirname(from.resolve(`${name}/package.json`))
}

/** The served path, such as ocr/worker.min.js, and the file in node_modules. */
export function localFiles(): Record<string, string> {
  const tesseract = packageDir('tesseract.js')
  // tesseract.js-core is a dependency of tesseract.js, not of the website.
  const core = packageDir('tesseract.js-core', createRequire(join(tesseract, 'package.json')))
  const deu = packageDir('@tesseract.js-data/deu')
  const pdfjs = packageDir('pdfjs-dist')

  const files: Record<string, string> = {
    'ocr/worker.min.js': join(tesseract, 'dist', 'worker.min.js'),
    // The smaller, integer version of the best German model.
    'ocr/lang/deu.traineddata.gz': join(deu, '4.0.0_best_int', 'deu.traineddata.gz'),
    'pdfjs/pdf.worker.min.mjs': join(pdfjs, 'build', 'pdf.worker.min.mjs'),
    // Image decoders for scans (JBIG2 and JPEG 2000), and colour conversion.
    'pdfjs/wasm/jbig2.wasm': join(pdfjs, 'wasm', 'jbig2.wasm'),
    'pdfjs/wasm/openjpeg.wasm': join(pdfjs, 'wasm', 'openjpeg.wasm'),
    'pdfjs/wasm/qcms_bg.wasm': join(pdfjs, 'wasm', 'qcms_bg.wasm'),
    'pdfjs/iccs/CGATS001Compat-v2-micro.icc': join(pdfjs, 'iccs', 'CGATS001Compat-v2-micro.icc'),
  }
  // The 14 standard PDF fonts, which pdf.js needs to read text in some PDFs.
  for (const name of readdirSync(join(pdfjs, 'standard_fonts'))) {
    files[`pdfjs/standard_fonts/${name}`] = join(pdfjs, 'standard_fonts', name)
  }
  // Tesseract picks one of these depending on what the browser supports.
  for (const variant of ['', '-simd', '-relaxedsimd']) {
    const name = `tesseract-core${variant}-lstm.wasm.js`
    files[`ocr/core/${name}`] = join(core, name)
  }
  for (const sample of SAMPLES) {
    files[samplePath(sample).slice(1)] = join(LETTERS_DIR, sample.folder, 'letter.txt')
  }
  return files
}

const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
}

export function localFilesPlugin(): Plugin {
  const files = localFiles()

  return {
    name: 'local-files',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = (request.url ?? '').split('?')[0]!.replace(/^\//, '')
        const file = files[path]
        if (!file) return next()
        response.setHeader('Content-Type', TYPES[extname(path)] ?? 'application/octet-stream')
        response.end(readFileSync(file))
      })
    },
    generateBundle() {
      for (const [path, file] of Object.entries(files)) {
        this.emitFile({ type: 'asset', fileName: path, source: readFileSync(file) })
      }
    },
  }
}
