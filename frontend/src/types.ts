// Mirrors backend/app/schemas.py and the response of POST /letters/analysis.

export interface Field {
  value: string
  quote: string
}

export interface Action {
  kind:
    | 'pay'
    | 'object'
    | 'submit_documents'
    | 'bring_documents'
    | 'attend'
    | 'respond'
    | 'apply'
    | 'other'
  required: boolean
  quote: string
}

export interface Amount {
  kind: 'payment_due' | 'refund' | 'information'
  value: string
  currency: string
  quote: string
}

export interface Deadline {
  kind: 'payment' | 'objection' | 'submission' | 'response' | 'application' | 'other'
  rule: { type: string }
  quote: string
}

export interface Appointment {
  date: string
  time: string | null
  location: string | null
  quote: string
}

export type UnresolvedReason =
  | 'letter_date_unknown'
  | 'receipt_date_unknown'
  | 'service_date_unknown'
  | 'finality_date_unknown'
  | 'recurring'
  | 'rule_unclear'
  | 'delivery_day_ambiguous'
  | 'quote_not_found'
  | 'date_not_in_quote'
  | 'date_implausible'
  | 'date_not_a_deadline'
  | 'several_dates'
  | 'period_not_in_quote'
  | 'delivery_rule_not_found'

export type DeadlineResult =
  | { status: 'calculated'; due_date: string }
  | { status: 'unresolved'; reason: UnresolvedReason }

export interface Analysis {
  extraction: {
    sender: Field | null
    reference: Field | null
    letter_date: Field | null
    subject: Field | null
    actions: Action[]
    amounts: Amount[]
    deadlines: Deadline[]
    appointments: Appointment[]
  }
  deadline_results: DeadlineResult[]
  unverified: string[]
  addresses_ai: boolean
  several_dates: Deadline['kind'][]
  source: 'pdf' | 'text'
  /** Null for pasted text, which has no pages. */
  page_count: number | null
  pages_without_text: number[]
  /** The kinds of personal details hidden from the AI. */
  hidden: HiddenKind[]
}

export interface TranslatedPassage {
  german: string
  english: string
}

export type HiddenKind = 'name' | 'address' | 'iban' | 'tax_number'
