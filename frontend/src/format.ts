import type { Action, Amount, Deadline, UnresolvedReason } from './types'

/** Matches MAX_UPLOAD_MB in backend/app/letters.py. */
export const MAX_UPLOAD_MB = 4
/** Matches MAX_CHARACTERS in backend/app/pdf_text.py. */
export const MAX_CHARACTERS = 100_000

export const deadlineLabels: Record<Deadline['kind'], string> = {
  payment: 'Payment',
  objection: 'Objection',
  submission: 'Documents to submit',
  response: 'Response',
  application: 'Application',
  other: 'Other deadline',
}

export const actionLabels: Record<Action['kind'], string> = {
  pay: 'Pay',
  object: 'File an objection',
  submit_documents: 'Submit documents',
  bring_documents: 'Bring documents',
  attend: 'Attend an appointment',
  respond: 'Respond',
  apply: 'Apply',
  other: 'Other',
}

export const amountLabels: Record<Amount['kind'], string> = {
  payment_due: 'To pay',
  refund: 'Refund',
  information: 'For information',
}

export const reasonTexts: Record<UnresolvedReason, string> = {
  letter_date_unknown: 'The date of the letter could not be confirmed.',
  receipt_date_unknown: 'It counts from the day the letter arrived, which is not in the letter.',
  service_date_unknown: 'It counts from formal delivery (Zustellung). Check the date on the envelope.',
  finality_date_unknown:
    'It counts from when the decision becomes final (Rechtskraft), which is not in the letter.',
  recurring: 'This repeats every month. See the quote for the day.',
  rule_unclear: 'The letter does not clearly say how this deadline is set.',
  delivery_day_ambiguous:
    'The assumed delivery day falls on a weekend, so the start of the period is uncertain.',
  quote_not_found: 'No reliable evidence for this was found in the letter. This deadline may be wrong.',
  date_not_in_quote: 'The AI’s answer does not match the quoted text. Read the quote carefully.',
  date_implausible: 'The date does not fit the date of the letter. This deadline may be wrong.',
  date_not_a_deadline: 'The letter does not clearly ask you to act by this date. Read the quote carefully.',
  several_dates: 'The letter gives several dates for this. Check which one applies to you.',
  period_not_in_quote: 'The AI’s answer does not match the quoted text. Read the quote carefully.',
  delivery_rule_not_found: 'The rule for when the letter counts as delivered was not found in it.',
}

const DAY = 24 * 60 * 60 * 1000

function toUtc(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`)
}

export function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(toUtc(isoDate))
}

/** Short day and month for a calendar tile. */
export function getDateParts(isoDate: string): { day: string; month: string } {
  const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
  return { day: String(Number(isoDate.slice(8, 10))), month: month.format(toUtc(isoDate)) }
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Whole calendar days until a date, in the viewer's own time zone. */
export function daysUntil(isoDate: string, now: Date): number {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((toUtc(isoDate) - today) / DAY)
}

export function describeDaysLeft(days: number): string {
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Passed yesterday'
  return days > 0 ? `In ${days} days` : `Passed ${-days} days ago`
}

export function formatAmount(value: string, currency: string): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(Number(value))
}

export function isPdf(file: { name: string; type: string }): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

export function checkFile(file: { name: string; type: string; size: number }): string | null {
  if (!isPdf(file)) return 'Please choose a PDF file.'
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
    return `This file is larger than ${MAX_UPLOAD_MB} MB.`
  }
  if (file.size === 0) return 'This file is empty.'
  return null
}

export const MAX_PHOTOS = 10
export const MAX_PHOTO_MB = 25
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** Returns a problem with the photos, or null if they can all be added. */
export function checkPhotos(
  photos: { name: string; type: string; size: number }[],
  alreadyAdded: number,
): string | null {
  if (alreadyAdded + photos.length > MAX_PHOTOS) {
    return `A letter can have up to ${MAX_PHOTOS} photos.`
  }
  for (const photo of photos) {
    if (!PHOTO_TYPES.includes(photo.type)) {
      return `${photo.name} is not a JPEG, PNG or WebP photo.`
    }
    if (photo.size > MAX_PHOTO_MB * 1024 * 1024) {
      return `${photo.name} is larger than ${MAX_PHOTO_MB} MB.`
    }
    if (photo.size === 0) return `${photo.name} is empty.`
  }
  return null
}

/** Counts characters as the backend does, so that emoji count once. */
export function countCharacters(text: string): number {
  return [...text.normalize('NFC').trim()].length
}

export function checkText(text: string): string | null {
  const characters = countCharacters(text)
  if (characters === 0) return 'Paste the text of the letter.'
  if (characters > MAX_CHARACTERS) {
    return `This text has more than ${MAX_CHARACTERS.toLocaleString('en-GB')} characters.`
  }
  return null
}
