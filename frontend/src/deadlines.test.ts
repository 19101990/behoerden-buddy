import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getOverview } from './deadlines.ts'
import type { DeadlineResult } from './types'

const NOW = new Date(2026, 11, 1, 12)

function overview(results: DeadlineResult[], unverified: string[] = []) {
  const deadlines = results.map((_, index) => ({
    kind: 'payment' as const,
    rule: { type: 'fixed_date' },
    quote: `quote ${index}`,
  }))
  return getOverview({ extraction: { deadlines }, deadline_results: results, unverified }, NOW)
}

const on = (due_date: string): DeadlineResult => ({ status: 'calculated', due_date })
const uncertain: DeadlineResult = { status: 'unresolved', reason: 'rule_unclear' }

test('the next deadline is the earliest one that has not passed', () => {
  const result = overview([on('2027-02-01'), on('2026-11-30'), on('2026-12-01'), uncertain])
  assert.equal(result.next?.date, '2026-12-01')
  assert.equal(result.next?.daysLeft, 0)
  assert.deepEqual(
    result.sorted.map((view) => view.index),
    [2, 0, 3, 1],
  )
  assert.equal(result.uncertain, 1)
  assert.equal(result.passed, 1)
})

test('an unverified deadline never shows its date', () => {
  const result = overview([on('2026-12-05'), on('2026-12-20')], ['deadlines.0'])
  assert.equal(result.next?.date, '2026-12-20')
  assert.equal(result.sorted[1]?.date, null)
  assert.equal(result.uncertain, 1)
})

test('there is no next deadline if none is certain', () => {
  assert.equal(overview([]).next, null)
  assert.equal(overview([uncertain]).next, null)
  assert.equal(overview([on('2026-11-30')]).next, null)
})

test('a missing result counts as uncertain', () => {
  const result = getOverview(
    {
      extraction: { deadlines: [{ kind: 'other', rule: { type: 'unclear' }, quote: 'x' }] },
      deadline_results: [],
      unverified: [],
    },
    NOW,
  )
  assert.equal(result.uncertain, 1)
})
