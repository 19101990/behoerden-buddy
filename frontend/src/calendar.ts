// Builds a calendar file (.ics, RFC 5545) on this device, from the deadlines
// and appointments the user approved. Nothing is sent anywhere.

export interface CalendarEntry {
  title: string
  /** YYYY-MM-DD. */
  date: string
  /** HH:MM, local time in Germany. Without a time, the entry lasts all day. */
  time: string | null
  location: string | null
  description: string
}

/** Appointment times in letters are local German times. */
const TIME_ZONE = 'Europe/Berlin'
const APPOINTMENT_MINUTES = 60

// Before an all-day entry, remind at 9:00 seven days and one day before. Its
// triggers count back from midnight at the start of the day.
const ALL_DAY_REMINDERS = ['-P6DT15H', '-PT15H']
const TIMED_REMINDERS = ['-P7D', '-P1D']

const BERLIN = [
  'BEGIN:VTIMEZONE',
  `TZID:${TIME_ZONE}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
]

/** Escapes text for a property value. */
export function escapeText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

const encoder = new TextEncoder()

/** Splits a line into parts of at most 75 bytes, never inside a character. */
export function foldLine(line: string): string {
  const parts: string[] = []
  let part = ''
  let bytes = 0
  for (const character of line) {
    const size = encoder.encode(character).length
    // Continuation lines start with a space, which counts towards the limit.
    const limit = parts.length === 0 ? 75 : 74
    if (bytes + size > limit) {
      parts.push(part)
      part = ''
      bytes = 0
    }
    part += character
    bytes += size
  }
  parts.push(part)
  return parts.join('\r\n ')
}

function compactDate(date: string): string {
  return date.replaceAll('-', '')
}

function nextDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + 1)
  return day.toISOString().slice(0, 10)
}

function addMinutes(date: string, time: string, minutes: number): { date: string; time: string } {
  // Counted as if in UTC, so that a change to summer time does not shift it.
  const moment = new Date(`${date}T${time}:00Z`)
  moment.setUTCMinutes(moment.getUTCMinutes() + minutes)
  const iso = moment.toISOString()
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}

function localTime(date: string, time: string): string {
  return `${compactDate(date)}T${time.replace(':', '')}00`
}

function utcStamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

function event(entry: CalendarEntry, stamp: string, id: string): string[] {
  const lines = ['BEGIN:VEVENT', `UID:${id}@behoerden-buddy`, `DTSTAMP:${stamp}`]
  if (entry.time) {
    const end = addMinutes(entry.date, entry.time, APPOINTMENT_MINUTES)
    lines.push(
      `DTSTART;TZID=${TIME_ZONE}:${localTime(entry.date, entry.time)}`,
      `DTEND;TZID=${TIME_ZONE}:${localTime(end.date, end.time)}`,
    )
  } else {
    lines.push(
      `DTSTART;VALUE=DATE:${compactDate(entry.date)}`,
      `DTEND;VALUE=DATE:${compactDate(nextDay(entry.date))}`,
      // An all-day reminder should not block the day.
      'TRANSP:TRANSPARENT',
    )
  }
  lines.push(`SUMMARY:${escapeText(entry.title)}`)
  if (entry.location) lines.push(`LOCATION:${escapeText(entry.location)}`)
  lines.push(`DESCRIPTION:${escapeText(entry.description)}`)
  for (const trigger of entry.time ? TIMED_REMINDERS : ALL_DAY_REMINDERS) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(entry.title)}`,
      `TRIGGER:${trigger}`,
      'END:VALARM',
    )
  }
  lines.push('END:VEVENT')
  return lines
}

export function buildCalendar(
  entries: CalendarEntry[],
  now: Date,
  makeId: () => string = () => crypto.randomUUID(),
): string {
  const stamp = utcStamp(now)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Behoerden Buddy//Letter dates//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...(entries.some((entry) => entry.time) ? BERLIN : []),
    ...entries.flatMap((entry) => event(entry, stamp, makeId())),
    'END:VCALENDAR',
  ]
  return lines.map(foldLine).join('\r\n') + '\r\n'
}
