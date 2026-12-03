"""Turn the AI's report into checked results."""

import datetime as dt

from pydantic import BaseModel

from app.deadlines import resolve_deadline, unresolved
from app.evidence import (
    contains_quote,
    find_amounts,
    find_dates,
    is_instalment,
    normalize,
    remove_ai_instructions,
)
from app.schemas import CalculatedDeadline, DeadlineResult, LetterExtraction


class LetterAnalysis(BaseModel):
    extraction: LetterExtraction
    # One entry per deadline, in the same order.
    deadline_results: list[DeadlineResult]
    # Findings the letter does not clearly support, such as "amounts.0".
    unverified: list[str]
    # The letter contains text that seems to address an AI.
    addresses_ai: bool
    # Kinds of deadline with several dates. They may be instalments, or one may be
    # wrong, so the reader should check which apply. Dates that are not listed as
    # instalments are shown as uncertain.
    several_dates: list[str]


def analyze(extraction: LetterExtraction, text: str) -> LetterAnalysis:
    checks: dict[str, bool] = {}
    original = normalize(text)
    text = remove_ai_instructions(text)

    if sender := extraction.sender:
        checks["sender"] = contains_quote(text, sender.quote)
    if reference := extraction.reference:
        checks["reference"] = contains_quote(text, reference.quote) and (
            contains_quote(reference.quote, reference.value)
        )
    if subject := extraction.subject:
        checks["subject"] = contains_quote(text, subject.quote)

    letter_date = None
    if found := extraction.letter_date:
        checks["letter_date"] = contains_quote(text, found.quote) and (
            find_dates(found.quote) == {found.value}
        )
        if checks["letter_date"]:
            letter_date = found.value

    for index, action in enumerate(extraction.actions):
        checks[f"actions.{index}"] = contains_quote(text, action.quote)
    for index, amount in enumerate(extraction.amounts):
        checks[f"amounts.{index}"] = contains_quote(text, amount.quote) and (
            amount.value in find_amounts(amount.quote)
        )
    for index, appointment in enumerate(extraction.appointments):
        checks[f"appointments.{index}"] = (
            contains_quote(text, appointment.quote)
            and find_dates(appointment.quote) == {appointment.date}
            and (
                appointment.time is None
                or f"{appointment.time:%H:%M}" in appointment.quote
            )
        )

    results: list[DeadlineResult] = []
    for index, deadline in enumerate(extraction.deadlines):
        quoted = contains_quote(text, deadline.quote)
        checks[f"deadlines.{index}"] = quoted
        results.append(
            resolve_deadline(deadline, letter_date, text)
            if quoted
            else unresolved("quote_not_found")
        )

    dates: dict[str, set[dt.date]] = {}
    for deadline, result in zip(extraction.deadlines, results, strict=True):
        if isinstance(result, CalculatedDeadline):
            dates.setdefault(deadline.kind, set()).add(result.due_date)
    several_dates = [kind for kind, found in dates.items() if len(found) > 1]

    # One of several dates may be wrong, for example from hidden instructions, so
    # only instalments listed with their own amount stay definite.
    for index, (deadline, result) in enumerate(
        zip(extraction.deadlines, results, strict=True)
    ):
        if (
            isinstance(result, CalculatedDeadline)
            and deadline.kind in several_dates
            and not is_instalment(text, result.due_date, deadline.quote)
        ):
            results[index] = unresolved("several_dates")

    return LetterAnalysis(
        extraction=extraction,
        deadline_results=results,
        unverified=[name for name, supported in checks.items() if not supported],
        addresses_ai=text != original,
        several_dates=several_dates,
    )
