import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkEnteredDate, listCandidates, toEntry } from './entries.ts'
import type { Analysis, Appointment, Deadline, DeadlineResult } from './types'

const NOW = new Date(2026, 11, 1, 12)

function letter({
  deadlines = [],
  results = [],
  appointments = [],
  unverified = [],
}: {
  deadlines?: Deadline[]
  results?: DeadlineResult[]
  appointments?: Appointment[]
  unverified?: string[]
}) {
  return {
    extraction: {
      sender: { value: 'Finanzamt Köln', quote: 'Finanzamt Köln' },
      reference: { value: '123/456', quote: '123/456' },
      letter_date: null,
      subject: { value: 'Steuerbescheid', quote: 'Steuerbescheid' },
      actions: [],
      amounts: [],
      deadlines,
      appointments,
    },
    deadline_results: results,
    unverified,
  } satisfies Pick<Analysis, 'extraction' | 'deadline_results' | 'unverified'>
}

const fixed: Deadline = { kind: 'payment', rule: { type: 'fixed_date' }, quote: 'bis 15.01.2027' }
const period: Deadline = { kind: 'objection', rule: { type: 'after_letter_date' }, quote: 'ein Monat' }
const on = (due_date: string): DeadlineResult => ({ status: 'calculated', due_date })

const appointment: Appointment = {
  date: '2027-01-20',
  time: '09:30:00',
  location: 'Zimmer 4',
  quote: 'am 20.01.2027 um 9:30 Uhr',
}

test('confirmed upcoming deadlines keep their date, and passed ones are left out', () => {
  const result = listCandidates(
    letter({ deadlines: [fixed, period, fixed], results: [on('2027-01-15'), on('2027-01-02'), on('2026-11-30')] }),
    NOW,
  )
  assert.deepEqual(
    result.map((candidate) => [candidate.key, candidate.date, candidate.calculated]),
    [
      ['deadlines.1', '2027-01-02', true],
      ['deadlines.0', '2027-01-15', false],
    ],
  )
})

test('an uncertain deadline is offered without a date, with the reason', () => {
  const [candidate] = listCandidates(
    letter({ deadlines: [period], results: [{ status: 'unresolved', reason: 'receipt_date_unknown' }] }),
    NOW,
  )
  assert.equal(candidate?.date, null)
  assert.match(candidate?.problem ?? '', /arrived/)
})

test('an unverified deadline is offered without its date', () => {
  const [candidate] = listCandidates(
    letter({ deadlines: [fixed], results: [on('2027-01-15')], unverified: ['deadlines.0'] }),
    NOW,
  )
  assert.equal(candidate?.date, null)
})

test('an unverified appointment is offered without its date, time or place', () => {
  const [candidate] = listCandidates(
    letter({ appointments: [appointment], unverified: ['appointments.0'] }),
    NOW,
  )
  assert.equal(candidate?.date, null)
  assert.equal(candidate?.time, null)
  assert.equal(candidate?.location, null)
  assert.equal(candidate?.timed, true)
})

test('a confirmed appointment keeps its time, and a passed one is left out', () => {
  const result = listCandidates(
    letter({ appointments: [appointment, { ...appointment, date: '2026-11-01' }] }),
    NOW,
  )
  assert.equal(result.length, 1)
  assert.equal(result[0]?.time, '09:30')
  assert.equal(result[0]?.location, 'Zimmer 4')
})

test('entered dates must be complete and not passed', () => {
  assert.equal(checkEnteredDate('2026-12-01', NOW), null)
  assert.equal(checkEnteredDate('2026-11-30', NOW), 'This date has passed.')
  assert.equal(checkEnteredDate('', NOW), 'Enter the date from the letter.')
})

test('an entry names the sender and quotes the letter, but only confirmed details', () => {
  const analysis = letter({ deadlines: [fixed], results: [on('2027-01-15')], unverified: ['reference'] })
  const [candidate] = listCandidates(analysis, NOW)
  assert.ok(candidate)
  const entry = toEntry(candidate, { date: '2027-01-15', time: null }, analysis)
  assert.equal(entry.title, 'Payment due: Finanzamt Köln')
  assert.match(entry.description, /Subject: Steuerbescheid/)
  assert.doesNotMatch(entry.description, /123\/456/)
  assert.match(entry.description, /„bis 15\.01\.2027“/)
})

test('an entered date is marked as entered by the user', () => {
  const analysis = letter({ deadlines: [period], results: [{ status: 'unresolved', reason: 'rule_unclear' }] })
  const [candidate] = listCandidates(analysis, NOW)
  assert.ok(candidate)
  const entry = toEntry(candidate, { date: '2027-01-10', time: null }, analysis)
  assert.equal(entry.date, '2027-01-10')
  assert.match(entry.description, /You entered this date/)
})
