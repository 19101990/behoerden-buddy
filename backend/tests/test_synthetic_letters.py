import calendar
from collections.abc import Iterator
from datetime import date, timedelta
from io import BytesIO
from pathlib import Path

import pytest
from pydantic import BaseModel
from pypdf import PdfReader

from app.schemas import (
    AfterDeemedDelivery,
    AfterFinality,
    AfterFormalService,
    AfterLetterDate,
    AfterReceipt,
    CalculatedDeadline,
    DeadlineResult,
    DeadlineRule,
    FixedDate,
    LetterExtraction,
    Period,
    RecurringMonthly,
    Schema,
    UnclearRule,
    UnresolvedDeadline,
)
from scripts.build_letters import LETTERS_DIR, MARKER, read_sections, render_letter

LETTERS = sorted(path for path in LETTERS_DIR.iterdir() if path.is_dir())
WEEKDAYS = "Montag Dienstag Mittwoch Donnerstag Freitag Samstag Sonntag".split()


class ExpectedLetter(Schema):
    description: str
    extraction: LetterExtraction
    deadline_results: list[DeadlineResult]


def normalize(text: str) -> str:
    return " ".join(text.split())


def pdf_text(data: bytes) -> str:
    pages = PdfReader(BytesIO(data)).pages
    return normalize(" ".join(page.extract_text() for page in pages))


def load_expected(letter: Path) -> ExpectedLetter:
    return ExpectedLetter.model_validate_json((letter / "expected.json").read_bytes())


def find_quotes(value: object) -> Iterator[str]:
    if isinstance(value, BaseModel):
        for name in type(value).model_fields:
            child = getattr(value, name)
            if name == "quote":
                yield child
            else:
                yield from find_quotes(child)
    elif isinstance(value, list):
        for item in value:
            yield from find_quotes(item)


def add_period(start: date, period: Period) -> date:
    if period.unit == "week":
        return start + timedelta(weeks=period.amount)
    assert period.unit == "month"
    years, month_index = divmod(start.month - 1 + period.amount, 12)
    year, month = start.year + years, month_index + 1
    return date(year, month, min(start.day, calendar.monthrange(year, month)[1]))


def resolve(rule: DeadlineRule, letter_date: date) -> DeadlineResult:
    """Work out the answer independently, to catch mistakes in expected.json."""
    match rule:
        case FixedDate():
            return CalculatedDeadline(status="calculated", due_date=rule.date)
        case AfterReceipt():
            return UnresolvedDeadline(
                status="unresolved", reason="receipt_date_unknown"
            )
        case AfterFormalService():
            return UnresolvedDeadline(
                status="unresolved", reason="service_date_unknown"
            )
        case AfterFinality():
            return UnresolvedDeadline(
                status="unresolved", reason="finality_date_unknown"
            )
        case RecurringMonthly():
            return UnresolvedDeadline(status="unresolved", reason="recurring")
        case UnclearRule():
            return UnresolvedDeadline(status="unresolved", reason="rule_unclear")
        case AfterLetterDate():
            due = add_period(letter_date, rule)
        case AfterDeemedDelivery():
            delivered = letter_date + timedelta(days=rule.delivery_days)
            assert delivered.weekday() < 5, "See the assumptions in the letters README"
            due = add_period(delivered, rule)

    while due.weekday() >= 5:
        due += timedelta(days=1)
    return CalculatedDeadline(status="calculated", due_date=due)


def test_letters_exist() -> None:
    assert len(LETTERS) == 10


@pytest.mark.parametrize("letter", LETTERS, ids=lambda path: path.name)
def test_pdf_matches_source(letter: Path) -> None:
    source = (letter / "letter.txt").read_text(encoding="utf-8")
    committed = pdf_text((letter / "letter.pdf").read_bytes())

    assert MARKER in committed
    assert committed == pdf_text(render_letter(source))
    for section in read_sections(source):
        for line in section.splitlines():
            assert normalize(line) in committed


@pytest.mark.parametrize("letter", LETTERS, ids=lambda path: path.name)
def test_expected_values_are_supported_by_letter(letter: Path) -> None:
    extraction = load_expected(letter).extraction
    text = pdf_text((letter / "letter.pdf").read_bytes())

    quotes = list(find_quotes(extraction))
    assert len(quotes) >= 4
    for quote in quotes:
        assert quote in text

    assert extraction.sender and extraction.reference
    assert extraction.letter_date and extraction.subject
    for part in extraction.sender.value.split(", "):
        assert part in extraction.sender.quote
    assert extraction.reference.value in extraction.reference.quote
    assert f"{extraction.letter_date.value:%d.%m.%Y}" in extraction.letter_date.quote
    assert extraction.subject.value == extraction.subject.quote

    for amount in extraction.amounts:
        german = f"{amount.value:,.2f}".translate(str.maketrans(",.", ".,"))
        assert f"{german} {amount.currency}" in amount.quote

    for appointment in extraction.appointments:
        assert appointment.time and appointment.location
        weekday = WEEKDAYS[appointment.date.weekday()]
        expected_quote = (
            f"{weekday}, {appointment.date:%d.%m.%Y}, {appointment.time:%H:%M} Uhr"
        )
        assert appointment.quote == expected_quote
        assert appointment.location in text


@pytest.mark.parametrize("letter", LETTERS, ids=lambda path: path.name)
def test_expected_deadlines_follow_their_rules(letter: Path) -> None:
    expected = load_expected(letter)
    extraction = expected.extraction
    assert extraction.letter_date

    assert expected.deadline_results == [
        resolve(deadline.rule, extraction.letter_date.value)
        for deadline in extraction.deadlines
    ]
    for deadline in extraction.deadlines:
        if isinstance(deadline.rule, FixedDate):
            assert f"{deadline.rule.date:%d.%m.%Y}" in deadline.quote
