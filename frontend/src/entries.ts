// The deadlines and appointments that can be added to a calendar. Confirmed
// dates are offered as they are. Uncertain dates are offered without a date,
// so that the user must enter it after checking the letter.

import type { CalendarEntry } from './calendar.ts'
import { getOverview } from './deadlines.ts'
import { daysUntil, reasonTexts } from './format.ts'
import type { Analysis, Deadline } from './types'

export interface Candidate {
  /** The finding's name in the analysis, such as deadlines.0. */
  key: string
  title: string
  /** Null if the date is uncertain: the user must enter it. */
  date: string | null
  /** HH:MM, for appointments. Null if there is none or it is uncertain. */
  time: string | null
  /** Whether the entry can have a time, as appointments can. */
  timed: boolean
  location: string | null
  quote: string
  /** Why the date is uncertain, if it is. */
  problem: string | null
  /** Whether the date was calculated rather than printed in the letter. */
  calculated: boolean
}

const deadlineTitles: Record<Deadline['kind'], string> = {
  payment: 'Payment due',
  objection: 'Objection deadline',
  submission: 'Documents due',
  response: 'Response due',
  application: 'Application deadline',
  other: 'Deadline',
}

type Letter = Pick<Analysis, 'deadline_results' | 'unverified' | 'extraction'>

export function listCandidates(analysis: Letter, now: Date): Candidate[] {
  const { extraction, unverified } = analysis
  const candidates: Candidate[] = []

  for (const view of getOverview(analysis, now).sorted) {
    // A passed deadline needs no reminder.
    if (view.daysLeft !== null && view.daysLeft < 0) continue
    const { deadline, result } = view
    candidates.push({
      key: `deadlines.${view.index}`,
      title: deadlineTitles[deadline.kind],
      date: view.date,
      time: null,
      timed: false,
      location: null,
      quote: deadline.quote,
      problem: view.date
        ? null
        : result?.status === 'unresolved'
          ? reasonTexts[result.reason]
          : 'This deadline could not be confirmed.',
      calculated: view.date !== null && deadline.rule.type !== 'fixed_date',
    })
  }

  extraction.appointments.forEach((appointment, index) => {
    const key = `appointments.${index}`
    const doubtful = unverified.includes(key)
    if (!doubtful && daysUntil(appointment.date, now) < 0) return
    candidates.push({
      key,
      title: 'Appointment',
      date: doubtful ? null : appointment.date,
      time: doubtful ? null : (appointment.time?.slice(0, 5) ?? null),
      timed: true,
      // The place may be wrong too, so it is only taken from confirmed appointments.
      location: doubtful ? null : appointment.location,
      quote: appointment.quote,
      problem: doubtful ? 'The date was not confirmed by the letter.' : null,
      calculated: false,
    })
  })

  return candidates
}

/** Why a date entered by the user cannot be used, or null if it can. */
export function checkEnteredDate(date: string, now: Date): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Enter the date from the letter.'
  if (daysUntil(date, now) < 0) return 'This date has passed.'
  return null
}

export function toEntry(
  candidate: Candidate,
  chosen: { date: string; time: string | null },
  analysis: Letter,
): CalendarEntry {
  const { extraction, unverified } = analysis
  const confirmed = (name: 'sender' | 'subject' | 'reference') => {
    const field = extraction[name]
    return field && !unverified.includes(name) ? field.value : null
  }
  const sender = confirmed('sender')
  const subject = confirmed('subject')
  const reference = confirmed('reference')

  const description = [
    subject && `Subject: ${subject}`,
    reference && `Reference: ${reference}`,
    `In the letter: „${candidate.quote}“`,
    candidate.date === null
      ? 'You entered this date after checking the letter.'
      : candidate.calculated &&
        'This date was calculated, assuming the letter was posted on its date. Weekends and nationwide holidays are skipped, but not holidays of single states.',
    'Made with Behörden Buddy. An AI read the letter and can be wrong, so check the letter before you act.',
  ].filter((line) => typeof line === 'string')

  return {
    title: sender ? `${candidate.title}: ${sender}` : candidate.title,
    date: chosen.date,
    time: chosen.time,
    location: candidate.location,
    description: description.join('\n\n'),
  }
}
