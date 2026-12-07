"""Read the text of an uploaded PDF. The file is untrusted and stays in memory."""

import logging
import unicodedata
from io import BytesIO
from typing import Literal

from pydantic import BaseModel
from pypdf import PdfReader

MAX_PAGES = 20
MAX_CHARACTERS = 100_000

# pypdf's messages can quote parts of the file, so they must not reach the logs.
logging.getLogger("pypdf").setLevel(logging.CRITICAL + 1)

PdfErrorCode = Literal[
    "not_a_pdf",
    "unreadable",
    "encrypted",
    "too_many_pages",
    "too_much_text",
    "too_complex",
    "no_text",
]


class LetterText(BaseModel):
    source: Literal["pdf", "text"]
    text: str
    # None for plain text, which has no pages.
    page_count: int | None
    # Page numbers from 1. These may be blank, or scans we cannot read yet.
    pages_without_text: list[int]


class PdfError(Exception):
    def __init__(self, code: PdfErrorCode) -> None:
        super().__init__(code)
        self.code: PdfErrorCode = code


def read_pdf(data: bytes) -> LetterText:
    if b"%PDF-" not in data[:1024]:
        raise PdfError("not_a_pdf")

    try:
        return _read(data)
    except PdfError:
        raise
    except Exception:
        # A broken file can fail in many ways, and the original message may
        # contain parts of the letter.
        raise PdfError("unreadable") from None


def _read(data: bytes) -> LetterText:
    reader = PdfReader(BytesIO(data))
    if reader.is_encrypted:
        raise PdfError("encrypted")

    page_count = len(reader.pages)
    if page_count > MAX_PAGES:
        raise PdfError("too_many_pages")

    pages: list[str] = []
    characters = 0
    for page in reader.pages:
        text = unicodedata.normalize("NFC", page.extract_text()).strip()
        characters += len(text)
        if characters > MAX_CHARACTERS:
            raise PdfError("too_much_text")
        pages.append(text)

    if characters == 0:
        raise PdfError("no_text")

    return LetterText(
        source="pdf",
        text="\n\n".join(page for page in pages if page),
        page_count=page_count,
        pages_without_text=[
            number for number, page in enumerate(pages, start=1) if not page
        ],
    )
