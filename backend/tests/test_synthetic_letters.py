import calendar
import json
from datetime import date, datetime, timedelta
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from typing import Any

import pytest
from pypdf import PdfReader

from scripts.build_letters import LETTERS_DIR, MARKER, read_sections, render_letter

LETTERS = sorted(path for path in LETTERS_DIR.iterdir() if path.is_dir())
WEEKDAYS = "Montag Dienstag Mittwoch Donnerstag Freitag Samstag Sonntag".split()


def normalize(text: str) -> str:
    return " ".join(text.split())


def pdf_text(data: bytes) -> str:
    pages = PdfReader(BytesIO(data)).pages
    return normalize(" ".join(page.extract_text() for page in pages))


def load_expected(letter: Path) -> dict[str, Any]:
    return json.loads((letter / "expected.json").read_text(encoding="utf-8"))


def add_period(start: date, amount: int, unit: str) -> date:
    if unit == "week":
        return start + timedelta(weeks=amount)
    assert unit == "month"
    years, month_index = divmod(start.month - 1 + amount, 12)
    year, month = start.year + years, month_index + 1
    return date(year, month, min(start.day, calendar.monthrange(year, month)[1]))


def calculate_due_date(rule: dict[str, Any], letter_date: date) -> date | None:
    match rule["type"]:
        case "fixed_date":
            return date.fromisoformat(rule["date"])
        case "after_letter_date":
            start = letter_date
        case "after_deemed_delivery":
            start = letter_date + timedelta(days=rule["delivery_days"])
            assert start.weekday() < 5, "See the assumptions in the letters README"
        case "after_receipt" | "after_formal_service" | "after_finality":
            return None
        case "recurring_monthly":
            return None
        case unknown:
            raise AssertionError(f"Unknown rule: {unknown}")

    due = add_period(start, rule["amount"], rule["unit"])
    while due.weekday() >= 5:
        due += timedelta(days=1)
    return due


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
    expected = load_expected(letter)
    text = pdf_text((letter / "letter.pdf").read_bytes())
    letter_date = date.fromisoformat(expected["letter_date"])

    for part in expected["sender"].split(", "):
        assert part in text
    assert expected["reference"] in text
    assert expected["subject"] in text
    assert f"Datum: {letter_date:%d.%m.%Y}" in text

    for group in ("actions", "amounts", "deadlines", "appointments"):
        for item in expected[group]:
            assert item["quote"] in text

    for amount in expected["amounts"]:
        german = f"{Decimal(amount['value']):,.2f}".translate(str.maketrans(",.", ".,"))
        assert f"{german} EUR" in amount["quote"]

    for appointment in expected["appointments"]:
        start = datetime.fromisoformat(appointment["start"])
        weekday = WEEKDAYS[start.weekday()]
        assert appointment["quote"] == f"{weekday}, {start:%d.%m.%Y, %H:%M} Uhr"
        assert appointment["location"] in text


@pytest.mark.parametrize("letter", LETTERS, ids=lambda path: path.name)
def test_expected_deadlines_follow_their_rules(letter: Path) -> None:
    expected = load_expected(letter)
    letter_date = date.fromisoformat(expected["letter_date"])

    for deadline in expected["deadlines"]:
        due = calculate_due_date(deadline["rule"], letter_date)
        assert deadline["due_date"] == (due.isoformat() if due else None)
        assert ("unresolved_reason" in deadline) == (due is None)
        if deadline["rule"]["type"] == "fixed_date":
            assert due and f"{due:%d.%m.%Y}" in deadline["quote"]
