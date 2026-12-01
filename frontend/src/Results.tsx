import { useEffect, useRef, type ReactNode } from 'react'
import {
  actionLabels,
  amountLabels,
  daysUntil,
  deadlineLabels,
  describeDaysLeft,
  formatAmount,
  formatDate,
  reasonTexts,
} from './format'
import type { Analysis, Deadline, DeadlineResult } from './types'

function Quote({ text }: { text: string }) {
  return (
    <blockquote lang="de">
      <span aria-hidden="true">„</span>
      {text}
      <span aria-hidden="true">“</span>
    </blockquote>
  )
}

function Unconfirmed() {
  return <p className="unconfirmed">Not confirmed by the letter. This may be wrong.</p>
}

function Section({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section>
      <h3>{title}</h3>
      {children.length > 0 ? <ul className="cards">{children}</ul> : <p className="muted">{empty}</p>}
    </section>
  )
}

function DeadlineCard({
  deadline,
  result,
  confirmed,
}: {
  deadline: Deadline
  result: DeadlineResult | undefined
  confirmed: boolean
}) {
  const calculated = result?.status === 'calculated' && confirmed ? result : null
  const days = calculated ? daysUntil(calculated.due_date, new Date()) : null
  const isPrinted = deadline.rule.type === 'fixed_date'

  return (
    <li className={calculated ? 'card deadline' : 'card deadline uncertain'}>
      <p className="label">{deadlineLabels[deadline.kind]}</p>
      {calculated && days !== null ? (
        <>
          <p className="date">
            <time dateTime={calculated.due_date}>{formatDate(calculated.due_date)}</time>
            <span className={days < 0 ? 'days passed' : 'days'}>{describeDaysLeft(days)}</span>
          </p>
          <p className="muted">
            {isPrinted
              ? 'This date is printed in the letter.'
              : 'Calculated, assuming the letter was posted on its date. Public holidays are ignored.'}
          </p>
        </>
      ) : (
        <>
          <p className="date">Date uncertain</p>
          <p>
            {result?.status === 'unresolved'
              ? reasonTexts[result.reason]
              : 'This deadline could not be confirmed.'}
          </p>
        </>
      )}
      <Quote text={deadline.quote} />
    </li>
  )
}

export function Results({ analysis }: { analysis: Analysis }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const { extraction, unverified } = analysis
  const isUnverified = (name: string) => unverified.includes(name)

  useEffect(() => heading.current?.focus(), [])

  const details = [
    { name: 'sender', label: 'From', field: extraction.sender },
    { name: 'subject', label: 'Subject', field: extraction.subject },
    { name: 'letter_date', label: 'Date of the letter', field: extraction.letter_date },
    { name: 'reference', label: 'Reference', field: extraction.reference },
  ]

  return (
    <div className="results">
      <h2 ref={heading} tabIndex={-1}>
        What we found
      </h2>

      {analysis.addresses_ai && (
        <div className="warning" role="alert">
          <strong>Be careful with this letter.</strong> It seems to contain instructions for an AI, which
          official letters normally do not. Check who sent it before you act on it.
        </div>
      )}
      {analysis.pages_without_text.length > 0 && (
        <div className="warning" role="alert">
          <strong>Not every page could be read.</strong> Page {analysis.pages_without_text.join(', ')} of{' '}
          {analysis.page_count} is blank or a scan. Check there for deadlines yourself.
        </div>
      )}

      {analysis.several_dates.length > 0 && (
        <div className="warning" role="alert">
          <strong>Check the dates.</strong> The letter gives several dates for:{' '}
          {analysis.several_dates.map((kind) => deadlineLabels[kind].toLowerCase()).join(', ')}. They may be
          instalments, or one of them may be wrong.
        </div>
      )}

      <Section title="Deadlines" empty="No deadlines were found. Please check the letter yourself.">
        {extraction.deadlines.map((deadline, index) => (
          <DeadlineCard
            key={index}
            deadline={deadline}
            result={analysis.deadline_results[index]}
            confirmed={!isUnverified(`deadlines.${index}`)}
          />
        ))}
      </Section>

      <Section title="Appointments" empty="No appointments were found.">
        {extraction.appointments.map((appointment, index) => (
          <li className="card" key={index}>
            <p className="date">
              <time dateTime={appointment.date}>{formatDate(appointment.date)}</time>
              {appointment.time && <span>{appointment.time.slice(0, 5)}</span>}
            </p>
            {appointment.location && <p lang="de">{appointment.location}</p>}
            {isUnverified(`appointments.${index}`) && <Unconfirmed />}
            <Quote text={appointment.quote} />
          </li>
        ))}
      </Section>

      <Section title="What to do" empty="Nothing to do was found.">
        {extraction.actions.map((action, index) => (
          <li className="card" key={index}>
            <p className="title">
              {actionLabels[action.kind]}
              <span className="tag">{action.required ? 'Required' : 'Optional'}</span>
            </p>
            {isUnverified(`actions.${index}`) && <Unconfirmed />}
            <Quote text={action.quote} />
          </li>
        ))}
      </Section>

      <Section title="Amounts" empty="No amounts were found.">
        {extraction.amounts.map((amount, index) => (
          <li className="card" key={index}>
            <p className="title">
              {formatAmount(amount.value, amount.currency)}
              <span className="tag">{amountLabels[amount.kind]}</span>
            </p>
            {isUnverified(`amounts.${index}`) && <Unconfirmed />}
            <Quote text={amount.quote} />
          </li>
        ))}
      </Section>

      <section>
        <h3>About the letter</h3>
        <dl className="card">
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
                    {isUnverified(name) && <Unconfirmed />}
                    <Quote text={field.quote} />
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="disclaimer">
        An AI read this letter and can be wrong or miss something. Always compare the results with the
        letter. This is not legal advice.
      </p>
    </div>
  )
}
