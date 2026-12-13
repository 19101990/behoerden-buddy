// Builds sw/sw.ts into sw.js, and gives it the list of the app's own files
// and the versions of the files it keeps.

import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { localFiles } from './local-files.ts'

const SOURCE = fileURLToPath(new URL('sw/sw.ts', import.meta.url))
/** Paths the service worker keeps when they are first used, not on install. */
const LIBRARY_PREFIXES = ['ocr/', 'pdfjs/']
/** Made-up letters are letters too: they are never kept. */
const NEVER_KEPT = ['samples/']

function hash(parts: Iterable<string | Uint8Array>): string {
  const digest = createHash('sha256')
  for (const part of parts) digest.update(part)
  return digest.digest('hex').slice(0, 16)
}

function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
}

export function serviceWorkerPlugin(): Plugin {
  let publicDir = ''

  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir
    },
    buildStart() {
      this.emitFile({ type: 'chunk', id: SOURCE, fileName: 'sw.js' })
    },
    generateBundle: {
      // After index.html and the local files have been added to the bundle.
      order: 'post',
      handler(_options, bundle) {
        const worker = bundle['sw.js']
        if (worker?.type !== 'chunk') throw new Error('sw.js is missing from the bundle')
        if (!bundle['index.html']) throw new Error('index.html is not in the bundle yet')
        if (worker.imports.length > 0) throw new Error('sw.js must not import anything')

        const library = (name: string) => LIBRARY_PREFIXES.some((prefix) => name.startsWith(prefix))
        const kept = (name: string) =>
          name !== 'sw.js' && !library(name) && !NEVER_KEPT.some((prefix) => name.startsWith(prefix))

        // Vite copies the public folder itself, so its files are not in the bundle.
        const names = [...Object.keys(bundle), ...filesIn(publicDir)].filter(kept).sort()
        // The page is fetched as /, not /index.html.
        const shell = names.map((name) => (name === 'index.html' ? '/' : `/${name}`))

        const contents = (name: string) => {
          const item = bundle[name]
          if (!item) return readFileSync(join(publicDir, name))
          return item.type === 'chunk' ? item.code : item.source
        }
        const version = hash(names.flatMap((name) => [name, contents(name)]))
        const libraries = hash(
          Object.entries(localFiles())
            .filter(([name]) => library(name))
            .sort(([a], [b]) => a.localeCompare(b))
            .flatMap(([name, file]) => [name, readFileSync(file)]),
        )

        worker.code = `self.BUILD = ${JSON.stringify({ version, shell, libraries })};\n${worker.code}`
      },
    },
  }
}
