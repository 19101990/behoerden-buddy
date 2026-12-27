import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildCalendar, escapeText, foldLine, type CalendarEntry } from './calendar.ts'

const NOW = new Date(Date.UTC(2026, 11, 1, 10, 30, 5, 123))

const deadline: CalendarEntry = {
  title: 'Deadline: Payment',
  date: '2027-01-15',
  time: null,
  location: null,
  description: 'Pay the tax.',
}

function build(entries: CalendarEntry[]) {
  let count = 0
  return buildCalendar(entries, NOW, () => `id-${++count}`)
}

/** Unfolds the lines, as a calendar app reads them. */
function lines(calendar: string): string[] {
  return calendar.replace(/\r\n /g, '').split('\r\n')
}

test('a deadline lasts all day and reminds at 9:00, seven days and one day before', () => {
  const result = lines(build([deadline]))
  assert.ok(result.includes('DTSTART;VALUE=DATE:20270115'))
  assert.ok(result.includes('DTEND;VALUE=DATE:20270116'))
  assert.ok(result.includes('TRIGGER:-P6DT15H'))
  assert.ok(result.includes('TRIGGER:-PT15H'))
  assert.ok(result.includes('DTSTAMP:20261201T103005Z'))
  assert.ok(result.includes('UID:id-1@behoerden-buddy'))
  // Without a time, no time zone is needed.
  assert.ok(!result.includes('BEGIN:VTIMEZONE'))
})

test('the day after the last day of a year is in the next year', () => {
  const result = lines(build([{ ...deadline, date: '2026-12-31' }]))
  assert.ok(result.includes('DTEND;VALUE=DATE:20270101'))
})

test('an appointment uses German time and lasts an hour', () => {
  const result = lines(
    build([{ ...deadline, title: 'Appointment', time: '23:30', location: 'Raum 1, 2. OG' }]),
  )
  assert.ok(result.includes('BEGIN:VTIMEZONE'))
  assert.ok(result.includes('DTSTART;TZID=Europe/Berlin:20270115T233000'))
  assert.ok(result.includes('DTEND;TZID=Europe/Berlin:20270116T003000'))
  assert.ok(result.includes('LOCATION:Raum 1\\, 2. OG'))
  assert.ok(result.includes('TRIGGER:-P7D'))
  assert.ok(result.includes('TRIGGER:-P1D'))
})

test('every entry gets its own event', () => {
  const result = lines(build([deadline, { ...deadline, date: '2027-02-01' }]))
  assert.equal(result.filter((line) => line === 'BEGIN:VEVENT').length, 2)
  assert.ok(result.includes('UID:id-2@behoerden-buddy'))
  assert.equal(result.at(-2), 'END:VCALENDAR')
  assert.equal(result.at(-1), '')
})

test('text is escaped', () => {
  assert.equal(escapeText('a\\b;c,d\ne'), 'a\\\\b\\;c\\,d\\ne')
})

test('long lines are folded at 75 bytes without splitting a character', () => {
  const line = `DESCRIPTION:${'ä'.repeat(100)}`
  const folded = foldLine(line)
  const encoder = new TextEncoder()
  for (const part of folded.split('\r\n')) assert.ok(encoder.encode(part).length <= 75)
  assert.equal(folded.replace(/\r\n /g, ''), line)
  assert.equal(foldLine('SHORT'), 'SHORT')
})
