// Finds the dates, amounts and IBANs in recognised text. Misread digits there
// are the most dangerous mistake, so the user compares each one with the photo.

export type MarkKind = 'date' | 'amount' | 'iban'

export interface Mark {
  kind: MarkKind
  start: number
  end: number
  /** Why the text cannot be right, if it can be proven. */
  problem: string | null
}

const MONTHS = [
  'januar',
  'februar',
  'märz',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'dezember',
]

// Digits are not preceded or followed by more digits or letters, so that a
// reference number like X000000004 does not count. Text recognition often
// misreads the points in dates as commas or adds spaces, so those are found
// too, and flagged.
const SEPARATOR = ' ?[.,‚:;] ?'
const NUMERIC_DATE = new RegExp(
  `(?<![\\p{L}\\d])(\\d{1,2})(${SEPARATOR})(\\d{1,2})(${SEPARATOR})(\\d{4}|\\d{2})(?![\\p{L}\\d])`,
  'gu',
)
const WRITTEN_DATE = new RegExp(
  `(?<![\\p{L}\\d])(\\d{1,2})(${SEPARATOR})(${MONTHS.join('|')}) (\\d{4})(?![\\p{L}\\d])`,
  'giu',
)
const AMOUNT =
  /(?<![\p{L}\d.,])((?:€|EUR) ?)?\d{1,3}(?:\.\d{3})*( ?[,.‚] ?)\d{2}(?![\d,]|\.\d)( ?(?:€|EUR|Euro)(?!\p{L}))?/gu
const IBAN = /(?<![\p{L}\d])[A-Z]{2}\d{2}(?: ?[A-Z\d]{4}){2,7}(?: ?[A-Z\d]{1,3})?(?![\p{L}\d])/gu

const MISREAD_PUNCTUATION = 'The punctuation looks misread.'

function dateProblem(day: number, month: number, year: number): string | null {
  if (month < 1 || month > 12) return 'There is no such month.'
  const fullYear = year < 100 ? 2000 + year : year
  const days = new Date(Date.UTC(fullYear, month, 0)).getUTCDate()
  if (day < 1 || day > days) return 'This day does not exist.'
  return null
}

/** Checks the two check digits, which catch nearly every misread character. */
export function ibanIsValid(iban: string): boolean {
  const compact = iban.replace(/ /g, '')
  if (compact.length < 15 || compact.length > 34) return false
  if (compact.startsWith('DE') && compact.length !== 22) return false
  const digits = (compact.slice(4) + compact.slice(0, 4)).replace(/[A-Z]/g, (letter) =>
    String(letter.charCodeAt(0) - 55),
  )
  let remainder = 0
  for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97
  return remainder === 1
}

export function findMarks(text: string): Mark[] {
  const marks: Mark[] = []
  const add = (kind: MarkKind, match: RegExpExecArray, problem: string | null) =>
    marks.push({ kind, start: match.index, end: match.index + match[0].length, problem })

  for (const match of text.matchAll(NUMERIC_DATE)) {
    const [, day, first, month, second, year] = match
    const misread = [first, second].some((separator) => separator !== '.' && separator !== '. ')
    add(
      'date',
      match,
      dateProblem(Number(day), Number(month), Number(year)) ??
        (misread ? MISREAD_PUNCTUATION : null) ??
        // Official letters write the year in full, and text recognition can
        // lose its end: 28.02.2026 became 28.02.20 in a shadowed photo.
        (year!.length === 2 ? 'The year has only two digits. Part of it may be missing.' : null),
    )
  }
  for (const match of text.matchAll(WRITTEN_DATE)) {
    const [, day, separator, month, year] = match
    const monthNumber = MONTHS.indexOf(month!.toLowerCase()) + 1
    const misread = separator !== '.' && separator !== '. '
    add(
      'date',
      match,
      dateProblem(Number(day), monthNumber, Number(year)) ?? (misread ? MISREAD_PUNCTUATION : null),
    )
  }
  for (const match of text.matchAll(AMOUNT)) {
    const [, before, separator, after] = match
    if (separator === ',') {
      add('amount', match, null)
    } else if (before || after) {
      // Without a currency, 12.50 is more likely a section or a time than an amount.
      add('amount', match, MISREAD_PUNCTUATION)
    }
  }
  for (const match of text.matchAll(IBAN)) {
    add('iban', match, ibanIsValid(match[0]) ? null : 'The check digits do not match.')
  }

  // Keep the first of overlapping marks, so that they can be shown inline.
  marks.sort((a, b) => a.start - b.start || b.end - a.end)
  const kept: Mark[] = []
  for (const mark of marks) {
    if (mark.start >= (kept.at(-1)?.end ?? 0)) kept.push(mark)
  }
  return kept
}

export interface Segment {
  text: string
  mark: Mark | null
}

/** Splits the text into marked and unmarked parts, in order. */
export function segment(text: string, marks: Mark[]): Segment[] {
  const segments: Segment[] = []
  let position = 0
  for (const mark of marks) {
    if (mark.start > position) segments.push({ text: text.slice(position, mark.start), mark: null })
    segments.push({ text: text.slice(mark.start, mark.end), mark })
    position = mark.end
  }
  if (position < text.length) segments.push({ text: text.slice(position), mark: null })
  return segments
}
