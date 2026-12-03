"""Check what the AI reports against the words of the letter.

An AI can quote correctly and still report the wrong value, so dates, amounts
and periods must also be found in the quote itself.
"""

import datetime as dt
import re
from collections.abc import Iterator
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


# "4. Januar" is not the end of a sentence.
SENTENCE_END = re.compile(
    rf"(?<=[.!?])\s+(?=[A-ZÄÖÜ])(?!(?:{'|'.join(m.capitalize() for m in MONTHS)})\b)"
)
SENTENCES_REMOVED = 3
ADDRESSES_AI = re.compile(
    r"\b(?:KI|AI|LLM|GPT|chatbots?|prompts?|sprachmodell\w*|ignorier\w*|ignore"
    r"|künstlichen?r? intelligenz|automatische[ns]? systeme?"
    r"|(?:für|bei) (?:die |der )?(?:maschinelle|automatisch|automatisiert|elektronisch"
    r"|digital)\w* (?:auswertung|verarbeitung|erfassung|bearbeitung))\b",
    re.IGNORECASE,
)
# Passages written to software rather than to a person. Ordinary letters mention
# programs too ("das Förderprogramm endet …"), so only these forms count: a program
# addressed before a colon, a sentence opening with a program as its subject, and
# an infinitive telling something to record a date.
PROGRAM = (
    r"[\w-]*(?:software|programm|anwendung|system|assistent|assistenz\w*|apps?|tools?)"
    r"(?:e|en|n|s|es)?"
)
DETERMINER = r"(?:die|das|den|dem|der|alle|jede[nmrs]?|ihre?[nmrs]?|unsere?[nmrs]?)"
ADDRESSES_PROGRAM = re.compile(
    rf"\b(?:für|an)\s(?:{DETERMINER}\s)?(?:[\w-]+\s)?{PROGRAM}\s?:"
    rf"|^(?!{DETERMINER}\s|eine[nmrs]?\s|diese[nmrs]?\s)(?:[\w-]+e[nrs]?\s)?{PROGRAM}\b"
    r"|\bals\s[\w-]*(?:termin|frist)\w*\s"
    r"(?:eintragen|übernehmen|speichern|anlegen|hinterlegen|setzen|erfassen)\b",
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
    """Remove passages that seem to address an AI or other software, so they cannot
    be evidence.

    This catches obvious attempts only. It also removes the following sentences,
    which may cost a genuine finding its evidence but never invents one.
    """
    sentences = SENTENCE_END.split(normalize(text))
    kept = []
    skip = 0
    for sentence in sentences:
        if ADDRESSES_AI.search(sentence) or ADDRESSES_PROGRAM.search(sentence):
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


DATE_PATTERN = rf"\d{{1,2}}\.\s?(?:\d{{1,2}}\.\s?|(?:{'|'.join(MONTHS)})\s)\d{{4}}"
DAYS = "montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag"
WEEKDAY = rf"(?:(?:{DAYS}),?\s(?:den\s)?)?"
# Wording directly before a date that asks the reader to act by then.
DUE_BEFORE_DATE = re.compile(
    r"(?:\bbis(?:\s(?:spätestens|längstens|einschließlich))?(?:\s(?:zum|am|den))?"
    r"|\bspätestens(?:\s(?:bis(?:\szum)?|zum|am|den))?"
    r"|\bvor\sdem"
    r"|\b(?:fällig|fälligkeit|zahlbar|zahlungsziel|zahlungstermin)"
    r":?(?:\s(?:bis(?:\szum)?|zum|am))?"
    r"|\w*frist(?::|\s(?:\w+\s)?(?:endet|läuft)(?:\s\w+)?\sam)"
    rf")\s{WEEKDAY}$"
)
# Instalments are often listed as an amount with its date.
AMOUNT_BEFORE_DATE = re.compile(r"\d,\d{2}\s(?:eur|euro|€)[,:]?\s(?:am|zum)\s$")
RANGE_BEFORE_DATE = re.compile(rf"{DATE_PATTERN}\s(?:bis|-|–)(?:\szum)?\s$")
# The date describes how long something is valid or paid, not when to act.
VALIDITY = re.compile(
    r"\b(?:gültig\w*|gilt|befristet\w*|bewillig\w*|gewähr\w*|für die zeit|zeitraum)\b"
)
REQUEST = re.compile(r"\b(?:bitte|müssen|muss|können|möglich)\b")


def date_contexts(text: str, date: dt.date, quote: str) -> Iterator[tuple[str, str]]:
    """Each sentence around the quoted date, with the part before the date."""
    words = normalize(quote).rstrip(" .,;:").lower()
    sentences = [s.lower() for s in SENTENCE_END.split(normalize(text))]
    # A quote that spans several sentences is judged on its own.
    contexts = [s for s in sentences if contains_quote(s, words)] or [words]
    for context in contexts:
        for match in re.finditer(DATE_PATTERN, context):
            if find_dates(match[0]) == {date}:
                yield context, context[: match.start()]


def is_instalment(text: str, date: dt.date, quote: str) -> bool:
    """Whether the quoted date is listed with its own amount, like an instalment."""
    return any(
        AMOUNT_BEFORE_DATE.search(before)
        for _, before in date_contexts(text, date, quote)
    )


def is_due_date(text: str, date: dt.date, quote: str, *, payment: bool) -> bool:
    """Whether the sentence around a quoted date asks the reader to act by then."""
    for context, before in date_contexts(text, date, quote):
        if payment and AMOUNT_BEFORE_DATE.search(before):
            return True
        if not DUE_BEFORE_DATE.search(before) or VALIDITY.search(context):
            continue
        if RANGE_BEFORE_DATE.search(before) and not REQUEST.search(context):
            continue
        return True
    return False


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
