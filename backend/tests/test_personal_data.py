import json
from pathlib import Path

import pytest

from app.analysis import analyze
from app.pdf_text import read_pdf
from app.personal_data import hide_personal_data, restore_extraction
from app.schemas import LetterExtraction
from scripts.build_letters import LETTERS_DIR

LETTERS = sorted(path for path in LETTERS_DIR.iterdir() if path.is_dir())

LETTER = """\
Stadt Musterstadt
Rathausprobe 3
00000 Musterstadt
Frau
Dr. Erika Beispiel-Muster
Testweg 5
00000 Musterstadt
Steuernummer: 123/456/78901
Steuer-ID: 12 345 678 901
Sehr geehrte Frau Dr. Beispiel-Muster,
bitte zahlen Sie 462,00 EUR bis zum 16.10.2026 auf das Konto
DE02 1203 0000 0000 2020 51. Ihr Termin: Raum 2, Rathausprobe 3, 00000 Musterstadt.
Frau Beispiel-Muster wohnt im Testweg 5.
"""


def test_personal_details_are_replaced() -> None:
    hidden = hide_personal_data(LETTER)

    for detail in (
        "Erika",
        "Beispiel-Muster",
        "Testweg 5",
        "123/456/78901",
        "12 345 678 901",
        "DE02 1203 0000 0000 2020 51",
    ):
        assert detail not in hidden.text
    assert hidden.kinds == ["name", "address", "iban", "tax_number"]
    assert "Sehr geehrte Frau Dr. [Name 3]," in hidden.text
    assert "wohnt im [Anschrift 1]." in hidden.text


def test_what_the_letter_needs_is_kept() -> None:
    hidden = hide_personal_data(LETTER)

    # The authority, its address, the town, dates and amounts.
    assert hidden.text.startswith(
        "Stadt Musterstadt\nRathausprobe 3\n00000 Musterstadt\n"
    )
    assert "Raum 2, Rathausprobe 3, 00000 Musterstadt." in hidden.text
    assert "462,00 EUR bis zum 16.10.2026" in hidden.text
    # Only the recipient's postcode line is hidden.
    assert "Testweg 5\n00000 Musterstadt" not in hidden.text
    assert hidden.text.count("00000 Musterstadt") == 2


def test_each_detail_has_its_own_placeholder() -> None:
    hidden = hide_personal_data(LETTER)

    assert hidden.details["[Name 1]"] == "Erika Beispiel-Muster"
    assert hidden.details["[Name 2]"] == "Erika"
    assert hidden.details["[Name 3]"] == "Beispiel-Muster"
    assert set(hidden.details.values()) >= {"Testweg 5", "00000 Musterstadt"}


def test_a_letter_without_personal_details_is_unchanged() -> None:
    text = "Sehr geehrte Damen und Herren,\nbitte zahlen Sie bis 01.02.2027."
    hidden = hide_personal_data(text)
    assert hidden.text == text
    assert hidden.kinds == []


@pytest.mark.parametrize(
    "text",
    [
        "Sehr geehrte Frau Ihres Vertrauens",
        "Ihr Herr Bürgermeister grüßt",
        "Herr und Frau",
    ],
)
def test_words_after_frau_or_herr_that_are_not_names(text: str) -> None:
    assert hide_personal_data(text).text == text


def test_a_date_after_a_tax_number_is_kept() -> None:
    hidden = hide_personal_data("Steuernummer 12345678901 15.10.2026")
    assert hidden.text == "Steuernummer [Steuernummer 1] 15.10.2026"


@pytest.mark.parametrize("letter", LETTERS, ids=lambda path: path.name)
def test_restored_answers_give_the_same_results(letter: Path) -> None:
    """An AI that copies the hidden text gives the same results, once restored."""
    text = read_pdf((letter / "letter.pdf").read_bytes()).text
    expected = json.loads((letter / "expected.json").read_text(encoding="utf-8"))
    original = LetterExtraction.model_validate_json(json.dumps(expected["extraction"]))
    hidden = hide_personal_data(text)

    # What such an AI would answer: the same, with the details hidden.
    answer = json.dumps(expected["extraction"], ensure_ascii=False)
    for placeholder, detail in sorted(
        hidden.details.items(), key=lambda item: len(item[1]), reverse=True
    ):
        answer = answer.replace(detail, placeholder)
    restored = restore_extraction(LetterExtraction.model_validate_json(answer), hidden)

    assert restored == original
    assert analyze(restored, text) == analyze(original, text)
