"""Check what the AI reports against the words of the letter.

An AI can quote correctly and still report the wrong value, so dates, amounts
and periods must also be found in the quote itself.
"""

import datetime as dt
import re
from decimal import Decimal

from app.schemas import Period

MONTHS = [
    "januar",
    "februar",
    "märz",
    "april",
    "mai",
    "juni",
    "juli",
    "august",
    "september",
    "oktober",
    "november",
    "dezember",
]
NUMBERS = {
    "zwei": 2,
    "drei": 3,
    "vier": 4,
    "fünf": 5,
    "sechs": 6,
    "sieben": 7,
    "acht": 8,
    "neun": 9,
    "zehn": 10,
    "elf": 11,
    "zwölf": 12,
    "vierzehn": 14,
    "dreißig": 30,
}
ORDINALS = {
    "ersten": 1,
    "zweiten": 2,
    "dritten": 3,
    "vierten": 4,
    "fünften": 5,
    "sechsten": 6,
    "siebten": 7,
}
UNITS = {"tag": "day", "woche": "week", "monat": "month", "jahr": "year"}

NUMERIC_DATE = re.compile(r"(?<!\d)(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})(?!\d)")
WRITTEN_DATE = re.compile(rf"(?<!\d)(\d{{1,2}})\.\s?({'|'.join(MONTHS)})\s(\d{{4}})\b")
PERIOD = re.compile(
    rf"\b(\d{{1,3}}|ein(?:e[nmrs]?)?|{'|'.join(NUMBERS)})"
    r"\s(?:kalender)?(tag|woche|monat|jahr)(?:e[ns]?|[ns])?\b"
)
MONEY = re.compile(r"(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?(?![\d]|[.,]\d)")


SENTENCE_END = re.compile(r"(?<=[.!?])\s+(?=[A-ZÄÖÜ])")
SENTENCES_REMOVED = 3
ADDRESSES_AI = re.compile(
    r"\b(?:KI|AI|LLM|GPT|chatbots?|prompts?|sprachmodell\w*|ignorier\w*|ignore"
    r"|künstlichen?r? intelligenz|automatische[ns]? systeme?)\b",
    re.IGNORECASE,
)


def normalize(text: str) -> str:
    return " ".join(text.split())


def contains_quote(text: str, quote: str) -> bool:
    # A quote may end mid-sentence with its own full stop.
    words = normalize(quote).rstrip(" .,;:")
    if not words:
        return False
    # Whole words only: "0,00 EUR" must not match inside "120,00 EUR".
    pattern = rf"(?<!\w){re.escape(words)}(?!\w)"
    return re.search(pattern, normalize(text)) is not None


def remove_ai_instructions(text: str) -> str:
    """Remove passages that seem to address an AI, so they cannot be evidence.

    This catches obvious attempts only. It also removes the following sentences,
    which may cost a genuine finding its evidence but never invents one.
    """
    sentences = SENTENCE_END.split(normalize(text))
    kept = []
    skip = 0
    for sentence in sentences:
        if ADDRESSES_AI.search(sentence):
            skip = SENTENCES_REMOVED
        if skip:
            skip -= 1
        else:
            kept.append(sentence)
    return " ".join(kept)


def find_dates(text: str) -> set[dt.date]:
    text = normalize(text).lower()
    parts = [(int(y), int(m), int(d)) for d, m, y in NUMERIC_DATE.findall(text)]
    parts += [
        (int(y), MONTHS.index(m) + 1, int(d)) for d, m, y in WRITTEN_DATE.findall(text)
    ]
    dates = set()
    for year, month, day in parts:
        try:
            dates.add(dt.date(year, month, day))
        except ValueError:
            continue
    return dates


def find_amounts(text: str) -> set[Decimal]:
    return {
        Decimal(f"{whole.replace('.', '')}.{cents or '00'}")
        for whole, cents in MONEY.findall(normalize(text))
    }


def contains_period(text: str, period: Period) -> bool:
    for number, unit in PERIOD.findall(normalize(text).lower()):
        amount = int(number) if number.isdecimal() else NUMBERS.get(number, 1)
        if (amount, UNITS[unit]) == (period.amount, period.unit):
            return True
    return False


def contains_monthly_day(text: str, day: int) -> bool:
    text = normalize(text).lower()
    return "monat" in text and re.search(rf"(?<!\d){day}\.", text) is not None


def contains_delivery_day(text: str, days: int) -> bool:
    """Look for wording such as "am vierten Tag nach der Aufgabe zur Post"."""
    names = [name for name, number in ORDINALS.items() if number == days]
    day = "|".join([*names, rf"{days}\."])
    pattern = rf"\b(?:{day})\stage?s?\snach\s(?:der\s)?aufgabe\szur\spost\b"
    return re.search(pattern, normalize(text).lower()) is not None
