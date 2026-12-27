import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { SAMPLES } from './samples.ts'
import { makeSamplePdf, moveDates, wrap } from './sampleLetter.ts'

const source = (folder: string) =>
  readFileSync(new URL(`../../data/synthetic-letters/${folder}/letter.txt`, import.meta.url), 'utf8')

const LETTER = 'Datum: 12.10.2026\nTermin: Dienstag, 10.11.2026, 09:30 Uhr'

function daysBetween(from: Date, german: string): number {
  const [day, month, year] = german.split('.').map(Number) as [number, number, number]
  const today = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  return (today - Date.UTC(year, month - 1, day)) / (24 * 60 * 60 * 1000)
}

test('the letter is dated 4 to 10 days before today, and weekdays stay right', () => {
  for (let offset = 0; offset < 14; offset++) {
    const today = new Date(2027, 5, 1 + offset, 12)
    const moved = moveDates(LETTER, today)
    const [letterDate, appointment] = [...moved.matchAll(/\d{2}\.\d{2}\.\d{4}/g)].map((m) => m[0])
    const ago = daysBetween(today, letterDate!)
    assert.ok(ago >= 4 && ago <= 10, `${letterDate} is ${ago} days before`)
    // The appointment stays 29 days after the letter, on a Tuesday.
    assert.equal(daysBetween(today, appointment!), ago - 29)
    const [d, m, y] = appointment!.split('.').map(Number) as [number, number, number]
    assert.equal(new Date(Date.UTC(y, m - 1, d)).getUTCDay(), 2)
  }
})

test('dates move across a year end', () => {
  // 53 weeks later, so the letter is dated 5 days before 31 December 2027.
  assert.equal(
    moveDates('Datum: 20.12.2026\nbis 05.01.2027', new Date(2027, 11, 31)),
    'Datum: 26.12.2027\nbis 11.01.2028',
  )
})

test('lines are broken at spaces, and long words are split', () => {
  assert.deepEqual(wrap('aaa bbb ccc', 7), ['aaa bbb', 'ccc'])
  assert.deepEqual(wrap('abcdefghij', 4), ['abcd', 'efgh', 'ij'])
  assert.deepEqual(wrap('', 4), [''])
})

for (const sample of SAMPLES) {
  test(`the ${sample.id} sample can be read as a PDF`, async () => {
    const text = source(sample.folder)
    const today = new Date(2027, 2, 15, 12)
    const pdf = await getDocument({ data: makeSamplePdf(text, today), useWorkerFetch: false }).promise
    let read = ''
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      read += content.items.map((item) => ('str' in item ? item.str : '')).join(' ') + ' '
    }
    // Every word of the letter is in the PDF, umlauts included.
    const moved = moveDates(text, today)
    for (const word of moved.split(/\s+/).filter((part) => part && part !== '---')) {
      assert.ok(read.includes(word), `"${word}" is missing`)
    }
    assert.match(read, /SYNTHETISCHER\s+TESTBRIEF/)
  })
}
