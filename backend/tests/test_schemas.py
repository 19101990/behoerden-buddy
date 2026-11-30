import copy
import json
from typing import Any

import pytest
from pydantic import TypeAdapter, ValidationError

from app.schemas import DeadlineRule, LetterExtraction

VALID: dict[str, Any] = {
    "sender": {"value": "Amt", "quote": "Amt"},
    "reference": None,
    "letter_date": {"value": "2026-10-05", "quote": "05.10.2026"},
    "subject": None,
    "actions": [{"kind": "pay", "required": True, "quote": "Bitte zahlen Sie"}],
    "amounts": [
        {
            "kind": "payment_due",
            "value": "12.50",
            "currency": "EUR",
            "quote": "12,50 EUR",
        },
    ],
    "deadlines": [
        {
            "kind": "payment",
            "rule": {"type": "fixed_date", "date": "2026-10-26"},
            "quote": "bis zum 26.10.2026",
        },
    ],
    "appointments": [
        {
            "date": "2026-11-10",
            "time": None,
            "location": None,
            "quote": "am 10.11.2026",
        },
    ],
}


def changed(path: list[str | int], value: Any) -> str:
    data = copy.deepcopy(VALID)
    target: Any = data
    for key in path[:-1]:
        target = target[key]
    target[path[-1]] = value
    return json.dumps(data)


def test_valid_extraction_survives_round_trip() -> None:
    extraction = LetterExtraction.model_validate_json(json.dumps(VALID))

    assert (
        LetterExtraction.model_validate_json(extraction.model_dump_json()) == extraction
    )
    assert extraction.model_dump(mode="json")["amounts"][0]["value"] == "12.50"


def test_letter_without_any_details_is_valid() -> None:
    empty = {
        key: [] if isinstance(value, list) else None for key, value in VALID.items()
    }

    LetterExtraction.model_validate_json(json.dumps(empty))


@pytest.mark.parametrize("field", VALID)
def test_fields_must_be_reported_explicitly(field: str) -> None:
    data = {key: value for key, value in VALID.items() if key != field}

    with pytest.raises(ValidationError, match="Field required"):
        LetterExtraction.model_validate_json(json.dumps(data))


@pytest.mark.parametrize(
    ("path", "value"),
    [
        (["summary"], "unexpected field"),
        (["deadlines", 0, "due_date"], "2026-10-26"),
        (["sender", "quote"], "   "),
        (["letter_date", "value"], 0),
        (["letter_date", "value"], "05.10.2026"),
        (["actions", 0, "required"], "yes"),
        (["actions", 0, "kind"], "ignore_letter"),
        (["amounts", 0, "value"], "-1.00"),
        (["amounts", 0, "value"], "12.505"),
        (["amounts", 0, "value"], "12,50"),
        (["amounts", 0, "currency"], "Euro"),
        (["appointments", 0, "date"], "2026-02-30"),
    ],
)
def test_invalid_values_are_rejected(path: list[str | int], value: Any) -> None:
    with pytest.raises(ValidationError):
        LetterExtraction.model_validate_json(changed(path, value))


@pytest.mark.parametrize(
    "rule",
    [
        {"type": "fixed_date", "date": "2026-10-26"},
        {"type": "after_letter_date", "amount": 2, "unit": "week"},
        {
            "type": "after_deemed_delivery",
            "delivery_days": 4,
            "amount": 1,
            "unit": "month",
        },
        {"type": "after_receipt", "amount": 10, "unit": "day"},
        {"type": "after_formal_service", "amount": 2, "unit": "week"},
        {"type": "after_finality", "amount": 1, "unit": "year"},
        {"type": "recurring_monthly", "day": 5, "start": None},
        {"type": "unclear"},
    ],
    ids=lambda rule: rule["type"],
)
def test_deadline_rules_are_accepted(rule: dict[str, Any]) -> None:
    parsed = TypeAdapter(DeadlineRule).validate_json(json.dumps(rule))

    assert parsed.model_dump(mode="json") == rule


@pytest.mark.parametrize(
    "rule",
    [
        {"type": "sometime"},
        {"amount": 1, "unit": "month"},
        {"type": "after_receipt"},
        {"type": "after_receipt", "amount": 0, "unit": "week"},
        {"type": "after_receipt", "amount": 1, "unit": "fortnight"},
        {"type": "after_receipt", "amount": 1, "unit": "week", "date": "2026-10-26"},
        {"type": "recurring_monthly", "day": 32, "start": None},
    ],
)
def test_invalid_deadline_rules_are_rejected(rule: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        TypeAdapter(DeadlineRule).validate_json(json.dumps(rule))


def test_ai_schema_has_no_calculated_due_date() -> None:
    schema = json.dumps(LetterExtraction.model_json_schema())

    assert "fixed_date" in schema
    assert "due_date" not in schema
    assert "unresolved" not in schema
