// Measures how well text recognition reads dates, amounts and IBANs from the
// synthetic photos made by backend/scripts/build_photos.py. Run in frontend/:
//
//   node scripts/measure-ocr.ts
//
// It prepares each photo as the website does (src/images.ts, src/lighting.ts),
// reads it with the same Tesseract version and German model, and compares the
// same marks the user checks. Results are written to evaluation-results/.
// With --as-before, the lighting is not evened out, to compare.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { createWorker, OEM } from 'tesseract.js'
import { evenOutLighting, fromGrey, toGrey } from '../src/lighting.ts'
import { findMarks, type MarkKind } from '../src/marks.ts'

const AS_BEFORE = process.argv.includes('--as-before')

const ROOT = join(import.meta.dirname, '..', '..')
const PHOTOS = join(ROOT, 'evaluation-results', 'ocr-photos')
const LETTER_SETS: Record<string, string> = {
  development: join(ROOT, 'data', 'synthetic-letters'),
  evaluation: join(ROOT, 'data', 'evaluation-letters'),
}
/** As in src/Photos.tsx, src/ocr.ts and src/images.ts. */
const LOW_CONFIDENCE = 70
const RETRY_BELOW = 60
const MAX_SIDE = 3000
/** The line at the foot of every synthetic letter, as in backend/scripts/build_letters.py. */
const MARKER = 'SYNTHETISCHER TESTBRIEF - FREI ERFUNDEN - KEIN AMTLICHES SCHREIBEN'

/** The same steps as preparePhoto in src/images.ts, with a canvas for Node. */
async function prepare(path: string, upsideDown = false): Promise<Buffer> {
  const image = await loadImage(path)
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
  const canvas = createCanvas(Math.round(image.width * scale), Math.round(image.height * scale))
  const context = canvas.getContext('2d')
  if (upsideDown) {
    context.translate(canvas.width, canvas.height)
    context.rotate(Math.PI)
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  if (!AS_BEFORE) {
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    fromGrey(evenOutLighting(toGrey(pixels.data), canvas.width, canvas.height), pixels.data)
    context.putImageData(pixels, 0, 0)
  }
  return canvas.encode('png')
}

interface Value {
  kind: MarkKind
  value: string
  /** The value in its line, to show what went wrong. */
  context: string
}

/** The marked values, compared without spaces, currency or case. */
function values(text: string, flagged: boolean): Value[] {
  return findMarks(text)
    .filter((mark) => (mark.problem !== null) === flagged)
    .map((mark) => {
      const raw = text.slice(mark.start, mark.end)
      const value =
        mark.kind === 'amount'
          ? (raw.match(/\d[\d.]*[,.‚] ?\d{2}/)?.[0] ?? raw)
          : raw.replace(/\s+/g, '').toLowerCase()
      const lineStart = text.lastIndexOf('\n', mark.start) + 1
      const lineEnd = text.indexOf('\n', mark.end)
      const context = text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd).trim()
      return { kind: mark.kind, value, context }
    })
}

/** Character error rate: edits needed per character of the source, spaces ignored. */
function errorRate(source: string, read: string): number {
  const a = source.replace(/\s+/g, '')
  const b = read.replace(/\s+/g, '')
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    previous = current
  }
  return previous[b.length]! / a.length
}

/** The text a photo shows, without the section markers of letter.txt. */
function sourceText(letterTxt: string): string {
  return letterTxt
    .split('\n')
    .filter((line) => line.trim() !== '---')
    .concat(MARKER)
    .join('\n')
}

interface Result {
  set: string
  letter: string
  condition: string
  confidence: number
  milliseconds: number
  errorRate: number
  expected: number
  correct: number
  flagged: number
  missing: Value[]
  wrong: Value[]
}

function countMatches(expected: Value[], found: Value[]) {
  const left = [...expected]
  const wrong: Value[] = []
  for (const value of found) {
    const index = left.findIndex((item) => item.kind === value.kind && item.value === value.value)
    if (index === -1) wrong.push(value)
    else left.splice(index, 1)
  }
  return { correct: expected.length - left.length, missing: left, wrong }
}

const require = createRequire(import.meta.url)
const deu = join(dirname(require.resolve('@tesseract.js-data/deu/package.json')), '4.0.0_best_int')
const worker = await createWorker('deu', OEM.LSTM_ONLY, { langPath: deu, cacheMethod: 'none' })

const results: Result[] = []
for (const [set, folder] of Object.entries(LETTER_SETS)) {
  for (const letter of readdirSync(join(PHOTOS, set)).sort()) {
    const source = sourceText(readFileSync(join(folder, letter, 'letter.txt'), 'utf8'))
    const expected = values(source, false)
    for (const photo of readdirSync(join(PHOTOS, set, letter)).sort()) {
      const path = join(PHOTOS, set, letter, photo)
      const started = performance.now()
      let { data } = await worker.recognize(await prepare(path))
      // As src/ocr.ts does: a page that reads badly may be upside down.
      if (data.confidence < RETRY_BELOW) {
        const turned = (await worker.recognize(await prepare(path, true))).data
        if (turned.confidence > data.confidence) data = turned
      }
      const milliseconds = performance.now() - started
      const { correct, missing, wrong } = countMatches(expected, values(data.text, false))
      results.push({
        set,
        letter,
        condition: photo.replace(/\.jpg$/, ''),
        confidence: data.confidence,
        milliseconds,
        errorRate: errorRate(source, data.text),
        expected: expected.length,
        correct,
        flagged: values(data.text, true).length,
        missing,
        wrong,
      })
      process.stdout.write('.')
    }
  }
}
await worker.terminate()
console.log()

const median = (numbers: number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}
const percent = (part: number, whole: number) => `${((100 * part) / whole).toFixed(1)} %`

const conditions = [...new Set(results.map((result) => result.condition))]
const rows = [...conditions, 'all'].map((condition) => {
  const group = results.filter((result) => condition === 'all' || result.condition === condition)
  const sum = (key: 'expected' | 'correct' | 'flagged') =>
    group.reduce((total, result) => total + result[key], 0)
  const expected = sum('expected')
  return [
    condition,
    group.length,
    `${percent(sum('correct'), expected)} (${sum('correct')} of ${expected})`,
    sum('flagged'),
    group.reduce((total, result) => total + result.missing.length, 0),
    group.reduce((total, result) => total + result.wrong.length, 0),
    group.filter((result) => result.confidence < LOW_CONFIDENCE).length,
    percent(median(group.map((result) => result.errorRate)), 1),
    `${(median(group.map((result) => result.milliseconds)) / 1000).toFixed(1)} s`,
  ]
})

const table = [
  '| Photo | Photos | Dates, amounts, IBANs read correctly | Flagged | Missing | **Wrong, not flagged** | Warned as hard to read | Character errors (median) | Time per photo (median) |',
  '|---|---|---|---|---|---|---|---|---|',
  ...rows.map((row) => `| ${row.join(' | ')} |`),
].join('\n')
console.log(table)

const wrong = results.flatMap((result) =>
  result.wrong.map((value) => ({ letter: result.letter, condition: result.condition, ...value })),
)
console.log(`\nWrong and not flagged: ${wrong.length}`)
for (const item of wrong) {
  console.log(`- ${item.letter}, ${item.condition}: ${item.kind} "${item.value}" in "${item.context}"`)
}

mkdirSync(join(ROOT, 'evaluation-results'), { recursive: true })
const day = new Date().toISOString().slice(0, 10)
const file = join(ROOT, 'evaluation-results', `ocr-${day}${AS_BEFORE ? '-as-before' : ''}.json`)
writeFileSync(file, JSON.stringify({ table, results }, null, 2))
console.log(`\nSaved ${file}`)
