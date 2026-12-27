import { useState } from 'react'
import { buildCalendar } from './calendar'
import { checkEnteredDate, listCandidates, toEntry, type Candidate } from './entries'
import { formatDate } from './format'
import { CalendarIcon, WarningIcon } from './icons'
import type { Analysis } from './types'

interface Choice {
  chosen: boolean
  /** Entered by the user, for an uncertain date. */
  date: string
  time: string
}

const EMPTY: Choice = { chosen: false, date: '', time: '' }

function download(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'letter-dates.ics'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Item({
  candidate,
  choice,
  now,
  onChange,
}: {
  candidate: Candidate
  choice: Choice
  now: Date
  onChange: (choice: Choice) => void
}) {
  const id = candidate.key.replace('.', '-')
  const uncertain = candidate.date === null
  const problem = uncertain && choice.date ? checkEnteredDate(choice.date, now) : null
  const usable = !uncertain || (choice.date !== '' && problem === null)

  function enter(change: Partial<Choice>) {
    const next = { ...choice, ...change }
    // A date that can no longer be used must not stay chosen.
    if (next.chosen && (!next.date || checkEnteredDate(next.date, now))) next.chosen = false
    onChange(next)
  }

  return (
    <li className={uncertain ? 'item uncertain' : 'item'}>
      <div className="item-body calendar-item">
        <label className={usable ? 'consent' : 'consent inactive'}>
          <input
            type="checkbox"
            checked={choice.chosen}
            disabled={!usable}
            onChange={(event) => onChange({ ...choice, chosen: event.target.checked })}
          />
          <span>
            <span className="title">{candidate.title}</span>
            <br />
            {candidate.date ? (
              <>
                <time dateTime={candidate.date}>{formatDate(candidate.date)}</time>
                {candidate.time && `, ${candidate.time}`}
              </>
            ) : (
              <span className="uncertain-label">Date uncertain</span>
            )}
          </span>
        </label>

        {uncertain && (
          <div className="calendar-entry">
            <p className="small">
              {candidate.problem} Read the quote, and enter the date only if the letter makes it clear.
            </p>
            <blockquote lang="de">
              <span aria-hidden="true">„</span>
              {candidate.quote}
              <span aria-hidden="true">“</span>
            </blockquote>
            <div className="calendar-fields">
              <label htmlFor={`${id}-date`}>
                Date
                <input
                  id={`${id}-date`}
                  type="date"
                  value={choice.date}
                  aria-invalid={problem ? true : undefined}
                  aria-describedby={problem ? `${id}-problem` : undefined}
                  onChange={(event) => enter({ date: event.target.value })}
                />
              </label>
              {candidate.timed && (
                <label htmlFor={`${id}-time`}>
                  Time, if given
                  <input
                    id={`${id}-time`}
                    type="time"
                    value={choice.time}
                    onChange={(event) => enter({ time: event.target.value })}
                  />
                </label>
              )}
            </div>
            {problem && (
              <p id={`${id}-problem`} className="unconfirmed small">
                <WarningIcon />
                {problem}
              </p>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

/** Lets the user choose deadlines and appointments, and downloads them as a calendar file. */
export function CalendarExport({ analysis }: { analysis: Analysis }) {
  // Fixed when the results are shown, so that the list does not change while it is open.
  const [now] = useState(() => new Date())
  const [candidates] = useState(() => listCandidates(analysis, now))
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [downloaded, setDownloaded] = useState<number | null>(null)

  if (candidates.length === 0) return null

  const choiceOf = (key: string) => choices[key] ?? EMPTY
  const chosen = candidates.filter((candidate) => choiceOf(candidate.key).chosen)

  function save() {
    const entries = chosen.map((candidate) => {
      const choice = choiceOf(candidate.key)
      return candidate.date
        ? toEntry(candidate, { date: candidate.date, time: candidate.time }, analysis)
        : toEntry(candidate, { date: choice.date, time: choice.time || null }, analysis)
    })
    download(buildCalendar(entries, new Date()))
    setDownloaded(entries.length)
  }

  return (
    <section className="panel" aria-labelledby="calendar-title">
      <h3 id="calendar-title">Add to your calendar</h3>
      <p className="muted small calendar-intro">
        Choose the dates to add. Each one reminds you 7 days and 1 day before. The file is made on
        this device, but your calendar app may copy it to its online service.
      </p>
      <ul>
        {candidates.map((candidate) => (
          <Item
            key={candidate.key}
            candidate={candidate}
            choice={choiceOf(candidate.key)}
            now={now}
            onChange={(choice) => {
              setChoices((current) => ({ ...current, [candidate.key]: choice }))
              setDownloaded(null)
            }}
          />
        ))}
      </ul>
      <div className="calendar-actions">
        <button type="button" className="primary" disabled={chosen.length === 0} onClick={save}>
          <CalendarIcon />
          {chosen.length === 0
            ? 'Download calendar file'
            : `Download calendar file (${chosen.length} ${chosen.length === 1 ? 'date' : 'dates'})`}
        </button>
        <p className="muted small" role="status">
          {downloaded !== null &&
            `Open the downloaded file to add ${downloaded === 1 ? 'the date' : `the ${downloaded} dates`} to your calendar.`}
        </p>
      </div>
    </section>
  )
}
