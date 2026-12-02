"""Data extracted from a letter, and the deadlines calculated from it.

The AI fills in `LetterExtraction`. It reports the rule behind a deadline but
never a calculated due date: our own code turns rules into a `DeadlineResult`.

Fields have no defaults on purpose. Something that is not in the letter must be
reported explicitly as null or as an empty list.
"""

import datetime as dt
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Quote = Annotated[Text, Field(description="Words copied exactly from the letter.")]


class Schema(BaseModel):
    # Strict mode stops silent conversions, such as a number becoming a date.
    # Load JSON with `model_validate_json`, so that date strings are accepted.
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)


class TextField(Schema):
    value: Text
    quote: Quote


class DateField(Schema):
    value: dt.date
    quote: Quote


class Action(Schema):
    kind: Literal[
        "pay",
        "object",
        "submit_documents",
        "bring_documents",
        "attend",
        "respond",
        "apply",
        "other",
    ]
    required: bool = Field(
        description="False if the recipient may choose not to do it."
    )
    quote: Quote


class Amount(Schema):
    kind: Literal["payment_due", "refund", "information"] = Field(
        description="Use information if the recipient neither owes nor receives it now."
    )
    value: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    currency: Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")]
    quote: Quote


class Period(Schema):
    amount: int = Field(ge=1)
    unit: Literal["day", "week", "month", "year"]


class FixedDate(Schema):
    type: Literal["fixed_date"]
    date: dt.date


class AfterLetterDate(Period):
    type: Literal["after_letter_date"]


class AfterDeemedDelivery(Period):
    """The letter counts as delivered a set number of days after posting."""

    type: Literal["after_deemed_delivery"]
    delivery_days: int = Field(ge=1)


class AfterReceipt(Period):
    """Starts when the letter actually arrives (Zugang)."""

    type: Literal["after_receipt"]


class AfterFormalService(Period):
    """Starts with documented formal delivery (Zustellung)."""

    type: Literal["after_formal_service"]


class AfterFinality(Period):
    """Starts when the decision can no longer be challenged (Rechtskraft)."""

    type: Literal["after_finality"]


class RecurringMonthly(Schema):
    type: Literal["recurring_monthly"]
    day: int = Field(ge=1, le=31)
    start: dt.date | None


class UnclearRule(Schema):
    """There is a deadline, but the letter does not clearly say how it is set."""

    type: Literal["unclear"]


DeadlineRule = Annotated[
    FixedDate
    | AfterLetterDate
    | AfterDeemedDelivery
    | AfterReceipt
    | AfterFormalService
    | AfterFinality
    | RecurringMonthly
    | UnclearRule,
    Field(discriminator="type"),
]


class Deadline(Schema):
    kind: Literal[
        "payment", "objection", "submission", "response", "application", "other"
    ]
    rule: DeadlineRule
    quote: Quote


class Appointment(Schema):
    date: dt.date
    time: dt.time | None = Field(
        description="Local time in Germany, without a time zone."
    )
    location: Text | None
    quote: Quote


class LetterExtraction(Schema):
    """Everything the AI reports about a letter."""

    sender: TextField | None
    reference: TextField | None
    letter_date: DateField | None
    subject: TextField | None
    actions: list[Action]
    amounts: list[Amount]
    deadlines: list[Deadline]
    appointments: list[Appointment]


class CalculatedDeadline(Schema):
    status: Literal["calculated"]
    due_date: dt.date


UnresolvedReason = Literal[
    # The letter does not say enough.
    "letter_date_unknown",
    "receipt_date_unknown",
    "service_date_unknown",
    "finality_date_unknown",
    "recurring",
    "rule_unclear",
    "delivery_day_ambiguous",
    # The letter does not clearly support what the AI reported.
    "quote_not_found",
    "date_not_in_quote",
    "date_implausible",
    "date_not_a_deadline",
    "several_dates",
    "period_not_in_quote",
    "delivery_rule_not_found",
]


class UnresolvedDeadline(Schema):
    status: Literal["unresolved"]
    reason: UnresolvedReason


DeadlineResult = Annotated[
    CalculatedDeadline | UnresolvedDeadline,
    Field(discriminator="status"),
]
