import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { CalendarExport } from './CalendarExport'
import { getOverview, type DeadlineOverview, type DeadlineView } from './deadlines'
import {
  actionLabels,
  amountLabels,
  deadlineLabels,
  describeDaysLeft,
  formatAmount,
  formatDate,
  getDateParts,
  reasonTexts,
} from './format'
import { ChevronIcon, PlaceIcon, QuestionIcon, WarningIcon } from './icons'
import { findTranslation } from './translation'
import type { Analysis, HiddenKind, TranslatedPassage } from './types'

/** The letter in English, for the quotes. Null if there is no translation. */
const Translation = createContext<TranslatedPassage[] | null>(null)

const hiddenLabels: Record<HiddenKind, string> = {
  name: 'name',
  address: 'address',
  iban: 'IBAN',
  tax_number: 'tax number',
}

/** "the name, address and tax number" */
function listHidden(kinds: HiddenKind[]): string {
  const labels = kinds.map((kind) => hiddenLabels[kind])
  const last = labels.pop()
  return `the ${labels.length > 0 ? `${labels.join(', ')} and ${last}` : last}`
}

/** Quotes of confirmed findings are folded away. Uncertain ones stay visible. */
function Quote({ texts, open = false }: { texts: string[]; open?: boolean }) {
  const passages = useContext(Translation)
  const quotes = texts.map((text, index) => {
    const english = passages && findTranslation(text, passages)
    return (
      <blockquote key={index}>
        <span lang="de">
          <span aria-hidden="true">„</span>
          {text}
          <span aria-hidden="true">“</span>
        </span>
        {english && (
          <span className="translation">
            <span className="visually-hidden">In English: </span>
            {english}
          </span>
        )}
      </blockquote>
    )
  })
  if (open) return quotes
  return (
    <details>
      <summary>
        In the letter
        <ChevronIcon />
      </summary>
      {quotes}
    </details>
  )
}

function Unconfirmed() {
  return (
    <p className="unconfirmed">
      <WarningIcon />
      Not confirmed by the letter. This may be wrong.
    </p>
  )
}

function Warning({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="notice warning" role="alert">
      <WarningIcon />
      <p>
        <strong>{title}</strong> {children}
      </p>
    </div>
  )
}

function Highlight({ overview }: { overview: DeadlineOverview }) {
  const { next, uncertain, passed, sorted } = overview
  const notes = [
    uncertain > 0 && `${uncertain} ${uncertain === 1 ? 'deadline has' : 'deadlines have'} no certain date`,
    passed > 0 && `${passed} ${passed === 1 ? 'deadline has' : 'deadlines have'} passed`,
  ].filter((note) => note !== false)

  if (next?.date && next.daysLeft !== null) {
    return (
      <div className="highlight">
        <p className="eyebrow">Next deadline · {deadlineLabels[next.deadline.kind]}</p>
        <p className="big">
          <time dateTime={next.date}>{formatDate(next.date)}</time>
        </p>
        <p className="days-left">{describeDaysLeft(next.daysLeft)}</p>
        {notes.length > 0 && <p className="also">Also check: {notes.join(', and ')}.</p>}
      </div>
    )
  }
  if (uncertain > 0) {
    return (
      <div className="highlight uncertain">
        <p className="eyebrow">Deadlines</p>
        <p className="big">Date uncertain</p>
        <p>
          There may be a deadline whose date could not be confirmed. Read the details below.
          {passed > 0 && ` Also check: ${passed} ${passed === 1 ? 'deadline has' : 'deadlines have'} passed.`}
        </p>
      </div>
    )
  }
  if (sorted.length > 0) {
    return (
      <div className="highlight passed">
        <p className="eyebrow">Deadlines</p>
        <p className="big">{passed === 1 ? 'The deadline has passed' : 'All deadlines have passed'}</p>
        <p>Check the letter and contact the sender if you have not acted yet.</p>
      </div>
    )
  }
  return (
    <div className="highlight none">
      <p className="eyebrow">Deadlines</p>
      <p className="big">No deadlines were found</p>
      <p>Please check the letter yourself.</p>
    </div>
  )
}

/** The whole letter, each German passage followed by its English translation. */
function LetterTranslation({ passages }: { passages: TranslatedPassage[] | null | undefined }) {
  if (passages === undefined) {
    return (
      <p className="muted small hidden-note" role="status">
        Translating the letter into English…
      </p>
    )
  }
  if (passages === null) {
    return (
      <p className="muted small hidden-note">
        The letter could not be translated this time. The results above are not affected.
      </p>
    )
  }
  return (
    <section className="panel" aria-labelledby="translation-title">
      <h3 id="translation-title">The letter in English</h3>
      <p className="muted small calendar-intro">
        Translated by the AI, which can be wrong. The German letter is what counts.
      </p>
      <details className="letter-translation">
        <summary>
          Show translation
          <ChevronIcon />
        </summary>
        <ol>
          {passages.map((passage, index) => (
            <li key={index}>
              <p lang="de">{passage.german}</p>
              {passage.english.trim() !== passage.german.trim() && (
                <p className="translation">{passage.english}</p>
              )}
            </li>
          ))}
        </ol>
      </details>
    </section>
  )
}

function DateTile({ date }: { date: string | null }) {
  if (!date) {
    return (
      <span className="tile unknown" aria-hidden="true">
        <QuestionIcon />
      </span>
    )
  }
  const { day, month } = getDateParts(date)
  return (
    <span className="tile" aria-hidden="true">
      <span>{month}</span>
      <strong>{day}</strong>
    </span>
  )
}

function DeadlineItem({ view }: { view: DeadlineView }) {
  const { deadline, result, date, daysLeft } = view

  return (
    <li className={date ? 'item' : 'item uncertain'}>
      <DateTile date={date} />
      <div className="item-body">
        <p className="item-head">
          <span className="title">{deadlineLabels[deadline.kind]}</span>
          {date && daysLeft !== null && (
            <span className={daysLeft < 0 ? 'tag passed' : 'tag'}>{describeDaysLeft(daysLeft)}</span>
          )}
        </p>
        {date ? (
          <>
            <p>
              <time dateTime={date}>{formatDate(date)}</time>
            </p>
            <p className="muted small">
              {deadline.rule.type === 'fixed_date'
                ? 'This date is printed in the letter.'
                : 'Calculated, assuming the letter was posted on its date. Weekends and nationwide holidays are skipped, but not holidays of single states.'}
            </p>
          </>
        ) : (
          <>
            <p className="uncertain-label">Date uncertain</p>
            <p>
              {result?.status === 'unresolved'
                ? reasonTexts[result.reason]
                : 'This deadline could not be confirmed.'}
            </p>
          </>
        )}
        <Quote texts={[deadline.quote]} open={!date} />
      </div>
    </li>
  )
}

export function Results({
  analysis,
  fromPhotos = false,
  hidden = false,
  translation,
}: {
  analysis: Analysis
  fromPhotos?: boolean
  /** Whether personal details were to be hidden from the AI. */
  hidden?: boolean
  /** The letter in English: undefined while it is being translated, null if it could not be. */
  translation?: TranslatedPassage[] | null
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const { extraction, unverified } = analysis
  const isUnverified = (name: string) => unverified.includes(name)
  const overview = getOverview(analysis, new Date())

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [])

  const missing = [
    extraction.actions.length === 0 && 'tasks',
    extraction.appointments.length === 0 && 'appointments',
    extraction.amounts.length === 0 && 'amounts',
  ].filter((name) => name !== false)

  const details = [
    { name: 'sender', label: 'From', field: extraction.sender },
    { name: 'subject', label: 'Subject', field: extraction.subject },
    { name: 'letter_date', label: 'Date of the letter', field: extraction.letter_date },
    { name: 'reference', label: 'Reference', field: extraction.reference },
  ]
  const confirmedQuotes = details.flatMap(({ name, field }) =>
    field && !isUnverified(name) ? [field.quote] : [],
  )

  return (
    <Translation.Provider value={translation ?? null}>
      <div className="results">
        <h2 ref={heading} tabIndex={-1}>
          What we found
        </h2>

        {analysis.addresses_ai && (
          <Warning title="Be careful with this letter.">
            It seems to contain instructions for an AI or other software, which official letters normally
            do not. Check who sent it before you act on it.
          </Warning>
        )}
        {fromPhotos && (
          <Warning title="This letter was read from images.">
            Text recognition can misread digits. Before you act, compare each date and amount below with
            the letter itself.
          </Warning>
        )}
        {analysis.pages_without_text.length > 0 && (
          <Warning title="Not every page could be read.">
            Page {analysis.pages_without_text.join(', ')} of {analysis.page_count} is blank or a scan. Check
            there for deadlines yourself.
          </Warning>
        )}

        {analysis.several_dates.length > 0 && (
          <Warning title="Check the dates.">
            The letter gives several dates for:{' '}
            {analysis.several_dates.map((kind) => deadlineLabels[kind].toLowerCase()).join(', ')}. One of them
            may be wrong, so only instalments with their own amount are shown as certain.
          </Warning>
        )}

        {hidden && (
          <p className="muted small hidden-note">
            {analysis.hidden.length > 0
              ? `Hidden from the AI: ${listHidden(analysis.hidden)}. They are shown here again.`
              : 'No names, addresses, IBANs or tax numbers were found to hide from the AI.'}
          </p>
        )}

        <Highlight overview={overview} />


        <div className="columns">
          <div className="column">
            {overview.sorted.length > 0 && (
              <section className="panel">
                <h3>Deadlines</h3>
                <ul>
                  {overview.sorted.map((view) => (
                    <DeadlineItem key={view.index} view={view} />
                  ))}
                </ul>
              </section>
            )}

            {extraction.appointments.length > 0 && (
              <section className="panel">
                <h3>Appointments</h3>
                <ul>
                  {extraction.appointments.map((appointment, index) => {
                    const doubtful = isUnverified(`appointments.${index}`)
                    return (
                      <li className={doubtful ? 'item uncertain' : 'item'} key={index}>
                        <DateTile date={doubtful ? null : appointment.date} />
                        <div className="item-body">
                          <p className="title">
                            <time dateTime={appointment.date}>{formatDate(appointment.date)}</time>
                            {appointment.time && `, ${appointment.time.slice(0, 5)}`}
                          </p>
                          {appointment.location && (
                            <p className="place" lang="de">
                              <PlaceIcon />
                              {appointment.location}
                            </p>
                          )}
                          {doubtful && <Unconfirmed />}
                          <Quote texts={[appointment.quote]} open={doubtful} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            {extraction.actions.length > 0 && (
              <section className="panel">
                <h3>What to do</h3>
                <ul>
                  {extraction.actions.map((action, index) => {
                    const doubtful = isUnverified(`actions.${index}`)
                    return (
                      <li className={doubtful ? 'item uncertain' : 'item'} key={index}>
                        <div className="item-body">
                          <p className="item-head">
                            <span className="title">{actionLabels[action.kind]}</span>
                            <span className={action.required ? 'tag strong' : 'tag'}>
                              {action.required ? 'Required' : 'Optional'}
                            </span>
                          </p>
                          {doubtful && <Unconfirmed />}
                          <Quote texts={[action.quote]} open={doubtful} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
          </div>

          <div className="column">
            {extraction.amounts.length > 0 && (
              <section className="panel">
                <h3>Amounts</h3>
                <ul>
                  {extraction.amounts.map((amount, index) => {
                    const doubtful = isUnverified(`amounts.${index}`)
                    return (
                      <li className={doubtful ? 'item uncertain' : 'item'} key={index}>
                        <div className="item-body">
                          <p className="item-head">
                            <span className="amount">{formatAmount(amount.value, amount.currency)}</span>
                            <span className={amount.kind === 'payment_due' ? 'tag strong' : 'tag'}>
                              {amountLabels[amount.kind]}
                            </span>
                          </p>
                          {doubtful && <Unconfirmed />}
                          <Quote texts={[amount.quote]} open={doubtful} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            <section className="panel">
              <h3>About the letter</h3>
              <dl>
                {details.map(({ name, label, field }) => (
                  <div key={name}>
                    <dt>{label}</dt>
                    <dd>
                      {!field ? (
                        <span className="muted">Not found</span>
                      ) : (
                        <>
                          {name === 'letter_date' ? (
                            formatDate(field.value)
                          ) : (
                            <span lang="de">{field.value}</span>
                          )}
                          {isUnverified(name) && (
                            <>
                              <Unconfirmed />
                              <Quote texts={[field.quote]} open />
                            </>
                          )}
                        </>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              {confirmedQuotes.length > 0 && <Quote texts={confirmedQuotes} />}
            </section>

            {missing.length > 0 && (
              <p className="muted small missing">Not found in this letter: {missing.join(', ')}.</p>
            )}
          </div>
        </div>

        <CalendarExport analysis={analysis} />

        <LetterTranslation passages={translation} />

        <p className="disclaimer">
          An AI read this letter and can be wrong or miss something. Always compare the results with the
          letter. This is not legal advice.
        </p>
      </div>
    </Translation.Provider>
  )
}
