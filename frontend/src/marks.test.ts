import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { findMarks, ibanIsValid, segment, type MarkKind } from './marks.ts'

function found(text: string): [MarkKind, string, string | null][] {
  return findMarks(text).map((mark) => [mark.kind, text.slice(mark.start, mark.end), mark.problem])
}

test('dates are found in both styles', () => {
  assert.deepEqual(found('Datum: 14.09.2026, Antrag vom 1.9.26 und 3. Oktober 2026.'), [
    ['date', '14.09.2026', null],
    ['date', '1.9.26', 'The year has only two digits. Part of it may be missing.'],
    ['date', '3. Oktober 2026', null],
  ])
})

test('a year that lost its end is flagged', () => {
  // As Tesseract read "enden zum 28.02.2026." from a shadowed photo.
  assert.deepEqual(found('enden zum 28.02.20:'), [
    ['date', '28.02.20', 'The year has only two digits. Part of it may be missing.'],
  ])
})

test('dates that cannot exist are flagged', () => {
  assert.deepEqual(found('31.09.2026 und 14.13.2026 und 29.02.2028'), [
    ['date', '31.09.2026', 'This day does not exist.'],
    ['date', '14.13.2026', 'There is no such month.'],
    ['date', '29.02.2028', null],
  ])
})

test('dates and amounts with misread punctuation are found and flagged', () => {
  // As Tesseract read "Antrag vom 01.09.2026" from a tilted photo.
  assert.deepEqual(found('Antrag vom 01 ‚09.2026 und 3, Oktober 2026, bis 14.09,2026'), [
    ['date', '01 ‚09.2026', 'The punctuation looks misread.'],
    ['date', '3, Oktober 2026', 'The punctuation looks misread.'],
    ['date', '14.09,2026', 'The punctuation looks misread.'],
  ])
  assert.deepEqual(found('Zahlen Sie 12.50 EUR oder 1.234 ,56 €. Seite 12.50 ohne Währung.'), [
    ['amount', '12.50 EUR', 'The punctuation looks misread.'],
    ['amount', '1.234 ,56 €', 'The punctuation looks misread.'],
  ])
})

test('reference numbers and sections are not dates or amounts', () => {
  assert.deepEqual(found('Versichertennummer: X000000004, § 38 SGB V, Version 1.2.3'), [])
})

test('amounts are found with and without currency', () => {
  assert.deepEqual(found('Zahlen Sie 1.234,56 EUR, 12,50 € oder € 7,00. Gebühr 3,00 Euro.'), [
    ['amount', '1.234,56 EUR', null],
    ['amount', '12,50 €', null],
    ['amount', '€ 7,00', null],
    ['amount', '3,00 Euro', null],
  ])
})

// Made-up IBANs with correct check digits.
const IBAN = 'DE89 3704 0044 0532 0130 00'

test('IBANs are checked', () => {
  assert.equal(ibanIsValid(IBAN), true)
  assert.equal(ibanIsValid(IBAN.replace(/ /g, '')), true)
  assert.equal(ibanIsValid('GB82 WEST 1234 5698 7654 32'), true)
  // One misread digit, and a German IBAN that is too short.
  assert.equal(ibanIsValid('DE89 3704 0044 0532 0180 00'), false)
  assert.equal(ibanIsValid('DE89 3704 0044 0532 0130'), false)
})

test('IBANs are found, and misread ones are flagged', () => {
  assert.deepEqual(found(`IBAN: ${IBAN}\nIBAN: DE89 3704 0044 0532 0180 00`), [
    ['iban', IBAN, null],
    ['iban', 'DE89 3704 0044 0532 0180 00', 'The check digits do not match.'],
  ])
})

test('correct letters have no flagged marks', () => {
  const folders = ['synthetic-letters', 'evaluation-letters']
  let letters = 0
  let dates = 0
  for (const folder of folders) {
    const root = join(import.meta.dirname, '..', '..', 'data', folder)
    for (const letter of readdirSync(root, { withFileTypes: true })) {
      if (!letter.isDirectory()) continue
      const text = readFileSync(join(root, letter.name, 'letter.txt'), 'utf8')
      const marks = findMarks(text)
      assert.deepEqual(marks.filter((mark) => mark.problem), [], letter.name)
      letters += 1
      dates += marks.filter((mark) => mark.kind === 'date').length
    }
  }
  assert.ok(letters >= 30 && dates >= letters, `${letters} letters, ${dates} dates`)
})

test('the text is split around the marks', () => {
  const text = 'Bis 14.09.2026 zahlen.'
  const parts = segment(text, findMarks(text))

  assert.deepEqual(
    parts.map((part) => [part.text, part.mark?.kind ?? null]),
    [
      ['Bis ', null],
      ['14.09.2026', 'date'],
      [' zahlen.', null],
    ],
  )
  assert.equal(parts.map((part) => part.text).join(''), text)
})
