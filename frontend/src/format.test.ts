import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkFile, daysUntil, describeDaysLeft, formatAmount, formatDate } from './format.ts'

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
  assert.equal(checkFile({ ...pdf, size: 5 * 1024 * 1024 }), null)
  assert.match(checkFile({ ...pdf, size: 5 * 1024 * 1024 + 1 }) ?? '', /larger than 5 MB/)
  assert.match(checkFile({ ...pdf, size: 0 }) ?? '', /empty/)
  assert.match(checkFile({ name: 'a.png', type: 'image/png', size: 10 }) ?? '', /PDF/)
})
