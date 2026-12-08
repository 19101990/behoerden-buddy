import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  checkPhotos,
  checkText,
  countCharacters,
  MAX_CHARACTERS,
  checkFile,
  daysUntil,
  describeDaysLeft,
  formatAmount,
  formatDate,
  formatSize,
  getDateParts,
} from './format.ts'

test('calendar tiles show the right day', () => {
  assert.deepEqual(getDateParts('2027-01-04'), { day: '4', month: 'Jan' })
  assert.deepEqual(getDateParts('2026-12-31'), { day: '31', month: 'Dec' })
})

test('file sizes are readable', () => {
  assert.equal(formatSize(10), '1 KB')
  assert.equal(formatSize(2900), '3 KB')
  assert.equal(formatSize(3 * 1024 * 1024), '3.0 MB')
})

test('dates do not shift between time zones', () => {
  // Whether there is a comma depends on the language data of the Node version.
  assert.match(formatDate('2026-10-19'), /^Monday,? 19 October 2026$/)
  assert.match(formatDate('2027-01-01'), /^Friday,? 1 January 2027$/)
})

test('days left count calendar days', () => {
  const lateEvening = new Date(2026, 9, 18, 23, 59)
  const earlyMorning = new Date(2026, 9, 18, 0, 1)
  for (const now of [lateEvening, earlyMorning]) {
    assert.equal(daysUntil('2026-10-18', now), 0)
    assert.equal(daysUntil('2026-10-19', now), 1)
    assert.equal(daysUntil('2026-10-17', now), -1)
    // Across the end of summer time.
    assert.equal(daysUntil('2026-10-28', now), 10)
  }
})

test('days left are described', () => {
  assert.equal(describeDaysLeft(0), 'Today')
  assert.equal(describeDaysLeft(1), 'Tomorrow')
  assert.equal(describeDaysLeft(12), 'In 12 days')
  assert.equal(describeDaysLeft(-1), 'Passed yesterday')
  assert.equal(describeDaysLeft(-3), 'Passed 3 days ago')
})

test('amounts keep their cents', () => {
  assert.equal(formatAmount('4812.00', 'EUR'), '€4,812.00')
  assert.equal(formatAmount('3.50', 'EUR'), '€3.50')
})

test('files are checked before upload', () => {
  const pdf = { name: 'letter.pdf', type: 'application/pdf', size: 1000 }
  assert.equal(checkFile(pdf), null)
  assert.equal(checkFile({ ...pdf, type: '' }), null)
  assert.equal(checkFile({ ...pdf, size: 4 * 1024 * 1024 }), null)
  assert.match(checkFile({ ...pdf, size: 4 * 1024 * 1024 + 1 }) ?? '', /larger than 4 MB/)
  assert.match(checkFile({ ...pdf, size: 0 }) ?? '', /empty/)
  assert.match(checkFile({ name: 'a.png', type: 'image/png', size: 10 }) ?? '', /PDF/)
})

test('pasted text is counted like the backend counts it', () => {
  assert.equal(countCharacters('  Frist\n'), 5)
  // A decomposed umlaut and an emoji each count once.
  assert.equal(countCharacters('Gebühr 📄'), 8)
})

test('pasted text must not be empty or too long', () => {
  assert.equal(checkText('Sehr geehrte Frau Müller'), null)
  assert.equal(checkText(' \n\t '), 'Paste the text of the letter.')
  assert.equal(checkText('x'.repeat(MAX_CHARACTERS)), null)
  assert.equal(checkText('x'.repeat(MAX_CHARACTERS + 1)), 'This text has more than 100,000 characters.')
})

test('photos are checked before they are read', () => {
  const photo = { name: 'page.jpg', type: 'image/jpeg', size: 3_000_000 }
  assert.equal(checkPhotos([photo, { ...photo, type: 'image/webp' }], 0), null)
  assert.equal(checkPhotos([photo], 10), 'A letter can have up to 10 photos.')
  assert.equal(checkPhotos([photo, photo], 9), 'A letter can have up to 10 photos.')
  assert.equal(
    checkPhotos([{ ...photo, name: 'page.heic', type: 'image/heic' }], 0),
    'page.heic is not a JPEG, PNG or WebP photo.',
  )
  assert.equal(checkPhotos([{ ...photo, size: 26 * 1024 * 1024 }], 0), 'page.jpg is larger than 25 MB.')
  assert.equal(checkPhotos([{ ...photo, size: 0 }], 0), 'page.jpg is empty.')
})
