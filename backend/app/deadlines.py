"""Calculate due dates from the rules found in a letter.

Calculated dates must never be too late. They assume the letter was posted on
its letter date. A period that ends on a weekend or a nationwide public holiday
moves to the next working day. Holidays of single states are ignored, because
the reader's state is unknown. A later posting or such a holiday could only
move the real deadline back.
"""

import calendar
import datetime as dt
from functools import cache
from typing import assert_never

from app.evidence import (
    contains_delivery_day,
    contains_monthly_day,
    contains_period,
    find_dates,
    is_due_date,
)
from app.schemas import (
    AfterDeemedDelivery,
    AfterFinality,
    AfterFormalService,
    AfterLetterDate,
    AfterReceipt,
    CalculatedDeadline,
    Deadline,
    DeadlineResult,
    FixedDate,
    Period,
    RecurringMonthly,
    UnclearRule,
    UnresolvedDeadline,
    UnresolvedReason,
)

SATURDAY = 5
MAX_FIXED_DATE_DISTANCE = dt.timedelta(days=731)
# Words showing that a period does not start with notification by post.
OTHER_STARTS = ("zustellung", "zugestellt", "zugang", "erhalt", "rechtskraft")


def unresolved(reason: UnresolvedReason) -> UnresolvedDeadline:
    return UnresolvedDeadline(status="unresolved", reason=reason)


def add_period(start: dt.date, period: Period) -> dt.date:
    match period.unit:
        case "day":
            return start + dt.timedelta(days=period.amount)
        case "week":
            return start + dt.timedelta(weeks=period.amount)
        case "month":
            months = period.amount
        case "year":
            months = period.amount * 12
    years, month_index = divmod(start.month - 1 + months, 12)
    year, month = start.year + years, month_index + 1
    last_day = calendar.monthrange(year, month)[1]
    return dt.date(year, month, min(start.day, last_day))


def easter_sunday(year: int) -> dt.date:
    """Easter Sunday in the Gregorian calendar (the anonymous Gregorian algorithm)."""
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    m = (32 + 2 * e + 2 * i - h - k) % 7
    n = (a + 11 * h + 22 * m) // 451
    month, day = divmod(h + m - 7 * n + 114, 31)
    return dt.date(year, month, day + 1)


@cache
def nationwide_holidays(year: int) -> frozenset[dt.date]:
    """The public holidays of every German state."""
    easter = easter_sunday(year)
    return frozenset(
        {
            dt.date(year, 1, 1),  # Neujahr
            easter - dt.timedelta(days=2),  # Karfreitag
            easter + dt.timedelta(days=1),  # Ostermontag
            dt.date(year, 5, 1),  # Tag der Arbeit
            easter + dt.timedelta(days=39),  # Christi Himmelfahrt
            easter + dt.timedelta(days=50),  # Pfingstmontag
            dt.date(year, 10, 3),  # Tag der Deutschen Einheit
            dt.date(year, 12, 25),  # 1. Weihnachtstag
            dt.date(year, 12, 26),  # 2. Weihnachtstag
        }
    )


def is_working_day(day: dt.date) -> bool:
    return day.weekday() < SATURDAY and day not in nationwide_holidays(day.year)


def end_of_period(start: dt.date, period: Period) -> CalculatedDeadline:
    due = add_period(start, period)
    while not is_working_day(due):
        due += dt.timedelta(days=1)
    return CalculatedDeadline(status="calculated", due_date=due)


def resolve_deadline(
    deadline: Deadline, letter_date: dt.date | None, text: str
) -> DeadlineResult:
    """Calculate a due date, or say why it cannot be trusted.

    The quote must already have been found in the letter's text.
    """
    rule, quote = deadline.rule, deadline.quote
    if isinstance(rule, Period) and not contains_period(quote, rule):
        return unresolved("period_not_in_quote")

    match rule:
        case FixedDate():
            if find_dates(quote) != {rule.date}:
                return unresolved("date_not_in_quote")
            if letter_date and not (
                letter_date <= rule.date <= letter_date + MAX_FIXED_DATE_DISTANCE
            ):
                return unresolved("date_implausible")
            payment = deadline.kind == "payment"
            if not is_due_date(text, rule.date, quote, payment=payment):
                return unresolved("date_not_a_deadline")
            return CalculatedDeadline(status="calculated", due_date=rule.date)
        case AfterReceipt():
            return unresolved("receipt_date_unknown")
        case AfterFormalService():
            return unresolved("service_date_unknown")
        case AfterFinality():
            return unresolved("finality_date_unknown")
        case RecurringMonthly():
            if not contains_monthly_day(quote, rule.day):
                return unresolved("date_not_in_quote")
            return unresolved("recurring")
        case UnclearRule():
            return unresolved("rule_unclear")
        case AfterLetterDate():
            # Guard against periods that really start with arrival or delivery.
            if "datum" not in quote.lower():
                return unresolved("rule_unclear")
            if letter_date is None:
                return unresolved("letter_date_unknown")
            return end_of_period(letter_date, rule)
        case AfterDeemedDelivery():
            if any(word in quote.lower() for word in OTHER_STARTS):
                return unresolved("rule_unclear")
            if not contains_delivery_day(text, rule.delivery_days):
                return unresolved("delivery_rule_not_found")
            if letter_date is None:
                return unresolved("letter_date_unknown")
            delivered = letter_date + dt.timedelta(days=rule.delivery_days)
            # Whether this day moves past a weekend or holiday depends on the
            # area of law.
            if not is_working_day(delivered):
                return unresolved("delivery_day_ambiguous")
            return end_of_period(delivered, rule)
        case _:
            assert_never(rule)
