"""Hide personal details from a letter before its text goes to the AI.

Hidden are the recipient's name and address, IBANs and tax numbers. Each
distinct detail becomes a placeholder such as [Name 1]. The details are put
back into the AI's answer on this server, so the AI never sees them and the
quotes can still be checked against the letter.

Details are found by patterns, not by understanding the letter. A name is found
after Frau or Herr, so a name without them, or in a letter that is not
addressed this way, can be missed.
"""

import json
import re
from typing import Any, Literal

from pydantic import BaseModel

from app.schemas import LetterExtraction

Kind = Literal["name", "address", "iban", "tax_number"]
LABELS: dict[Kind, str] = {
    "name": "Name",
    "address": "Anschrift",
    "iban": "IBAN",
    "tax_number": "Steuernummer",
}
PLACEHOLDER = re.compile(rf"\[(?:{'|'.join(LABELS.values())}) \d+\]")

NAME_WORD = r"[A-ZÄÖÜ][a-zäöüß]+(?:-[A-ZÄÖÜ][a-zäöüß]+)?"
TITLES = r"(?:(?:Dr|Prof)\.(?:[ \t]+|(?=[A-ZÄÖÜ])))*"
# "Frau Erika Beispiel", "Herrn\nDr. Paul Probe", "Sehr geehrter Herr Probe".
SALUTED_NAME = re.compile(
    rf"\b(?:Frau|Herrn?)\s+{TITLES}({NAME_WORD}(?:[ \t]+{NAME_WORD}){{0,3}})"
)
# Capitalised words that follow Frau or Herr but are not names.
NOT_NAMES = {
    "Ihr",
    "Ihre",
    "Ihrem",
    "Ihren",
    "Ihrer",
    "Ihres",
    "Sie",
    "Und",
    "Oder",
    "Doktor",
    "Professor",
    "Professorin",
    "Bürgermeister",
    "Bürgermeisterin",
    "Oberbürgermeister",
    "Oberbürgermeisterin",
    "Präsident",
    "Präsidentin",
    "Rechtsanwalt",
    "Rechtsanwältin",
    "Kollege",
    "Kollegin",
}
# The recipient's name at the start of a line, followed by their address.
RECIPIENT = re.compile(rf"^(?:Frau|Herrn?)\s+{TITLES}{NAME_WORD}[^\n]*$", re.MULTILINE)
POSTCODE_LINE = re.compile(r"^\d{5}[ \t]+\S")
# The next line, without its surrounding spaces.
LINE = re.compile(r"\n[ \t]*([^\n]*?)[ \t]*(?=\r?\n|$)")
ADDRESS_LINES = 3

IBAN = re.compile(
    r"(?<![A-Za-z\d])[A-Z]{2}\d{2}(?: ?[A-Z\d]{4}){2,7}(?: ?[A-Z\d]{1,3})?"
    r"(?![A-Za-z\d])"
)
# 123/456/78901 and the like. Dates use points, so they never match.
TAX_NUMBER_FORMAT = re.compile(r"(?<![\d/])\d{2,3}/\d{3,4}/\d{4,5}(?![\d/])")
# A number after its label, without spaces, so that a following date is not taken.
TAX_NUMBER_LABELLED = re.compile(
    r"\b(?:Steuernummer|Steuer-Nr\.|St\.-?Nr\.|StNr\.?)\s*:?\s*(\d[\d/]*\d)",
    re.IGNORECASE,
)
TAX_ID = re.compile(
    r"\b(?:Steuer-?ID|Steuer-Identifikationsnummer|(?:steuerliche\w* )?"
    r"Identifikationsnummer|IdNr\.?)\s*:?\s*(\d{2} ?\d{3} ?\d{3} ?\d{3})(?!\d)",
    re.IGNORECASE,
)


class HiddenText(BaseModel):
    text: str
    # Placeholder to original detail.
    details: dict[str, str]
    kinds: list[Kind]


def find_names(text: str) -> list[str]:
    """Names after Frau or Herr, and each of their words on its own."""
    names: list[str] = []
    for match in SALUTED_NAME.finditer(text):
        words: list[str] = []
        for word in match.group(1).split():
            if word in NOT_NAMES:
                break
            words.append(word)
        if words:
            names.append(" ".join(words))
            names += [word for word in words if len(word) >= 3]
    return names


def find_addresses(text: str) -> tuple[list[str], list[re.Match[str]]]:
    """The recipient's street lines, and their postcode lines.

    A street line is hidden wherever it appears. The postcode line is hidden only
    in the recipient's address, because the authority is often in the same town.
    """
    streets: list[str] = []
    postcodes: list[re.Match[str]] = []
    for match in RECIPIENT.finditer(text):
        # The name may be on the line after Frau or Herrn, so start after it.
        lines = list(LINE.finditer(text, match.end()))[:ADDRESS_LINES]
        for end, line in enumerate(lines):
            if POSTCODE_LINE.match(line.group(1)):
                streets += [found.group(1) for found in lines[:end] if found.group(1)]
                postcodes.append(line)
                break
    return streets, postcodes


def find_details(text: str) -> list[tuple[Kind, str]]:
    found: list[tuple[Kind, str]] = []
    found += [("name", name) for name in find_names(text)]
    found += [("address", line) for line in find_addresses(text)[0]]
    found += [("iban", match.group()) for match in IBAN.finditer(text)]
    found += [("tax_number", m.group()) for m in TAX_NUMBER_FORMAT.finditer(text)]
    for pattern in (TAX_NUMBER_LABELLED, TAX_ID):
        found += [("tax_number", m.group(1)) for m in pattern.finditer(text)]
    return found


def hide_personal_data(text: str) -> HiddenText:
    placeholders: dict[str, str] = {}
    counts: dict[Kind, int] = {}
    kinds: set[Kind] = set()

    def placeholder(kind: Kind, detail: str) -> str:
        if detail not in placeholders:
            counts[kind] = counts.get(kind, 0) + 1
            placeholders[detail] = f"[{LABELS[kind]} {counts[kind]}]"
            kinds.add(kind)
        return placeholders[detail]

    details = find_details(text)
    postcodes = find_addresses(text)[1]
    for kind, detail in details:
        placeholder(kind, detail)

    # Postcode lines first, by their place in the text, from the end so that
    # earlier positions stay right.
    for line in reversed(postcodes):
        start, end = line.span(1)
        text = text[:start] + placeholder("address", line.group(1)) + text[end:]

    if details:
        # Longest first, so that "Erika Beispiel" is hidden as one name, and
        # whole words only, so that a name inside a longer word stays.
        longest = sorted({detail for _, detail in details}, key=len, reverse=True)
        pattern = re.compile(
            rf"(?<!\w)(?:{'|'.join(re.escape(detail) for detail in longest)})(?!\w)"
        )
        text = pattern.sub(lambda match: placeholders[match.group()], text)

    return HiddenText(
        text=text,
        details={placeholder: detail for detail, placeholder in placeholders.items()},
        kinds=[kind for kind in LABELS if kind in kinds],
    )


def restore(value: Any, details: dict[str, str]) -> Any:
    """Put the hidden details back into every text of an answer."""
    if isinstance(value, str):
        return PLACEHOLDER.sub(
            lambda match: details.get(match.group(), match.group()), value
        )
    if isinstance(value, list):
        return [restore(item, details) for item in value]
    if isinstance(value, dict):
        return {key: restore(item, details) for key, item in value.items()}
    return value


def restore_extraction(
    extraction: LetterExtraction, hidden: HiddenText
) -> LetterExtraction:
    if not hidden.details:
        return extraction
    answer = restore(extraction.model_dump(mode="json"), hidden.details)
    # The schemas are strict, so dates are read from JSON like the AI's answer.
    return LetterExtraction.model_validate_json(json.dumps(answer))
