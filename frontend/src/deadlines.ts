import { daysUntil } from './format.ts'
import type { Analysis, Deadline, DeadlineResult } from './types'

export interface DeadlineView {
  index: number
  deadline: Deadline
  result: DeadlineResult | undefined
  /** Only set if the date is confirmed. Everything else is uncertain. */
  date: string | null
  daysLeft: number | null
}

export interface DeadlineOverview {
  /** Upcoming first, then uncertain, then passed. */
  sorted: DeadlineView[]
  next: DeadlineView | null
  uncertain: number
  passed: number
}

function rank({ daysLeft }: DeadlineView): number {
  if (daysLeft === null) return 1
  return daysLeft >= 0 ? 0 : 2
}

export function getOverview(
  analysis: Pick<Analysis, 'deadline_results' | 'unverified'> & {
    extraction: Pick<Analysis['extraction'], 'deadlines'>
  },
  now: Date,
): DeadlineOverview {
  const views = analysis.extraction.deadlines.map((deadline, index): DeadlineView => {
    const result = analysis.deadline_results[index]
    const confirmed =
      result?.status === 'calculated' && !analysis.unverified.includes(`deadlines.${index}`)
    const date = confirmed ? result.due_date : null
    return { index, deadline, result, date, daysLeft: date ? daysUntil(date, now) : null }
  })
  const sorted = views.toSorted(
    (a, b) => rank(a) - rank(b) || (a.daysLeft ?? 0) - (b.daysLeft ?? 0) || a.index - b.index,
  )
  return {
    sorted,
    next: sorted.find((view) => view.daysLeft !== null && view.daysLeft >= 0) ?? null,
    uncertain: views.filter((view) => view.daysLeft === null).length,
    passed: views.filter((view) => view.daysLeft !== null && view.daysLeft < 0).length,
  }
}
