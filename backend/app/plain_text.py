"""Read a letter that was sent as plain text, for example pasted by the user."""

import unicodedata
from typing import Literal

from app.pdf_text import MAX_CHARACTERS, LetterText

TextErrorCode = Literal["not_utf8", "no_text", "too_much_text"]


class TextError(Exception):
    def __init__(self, code: TextErrorCode) -> None:
        super().__init__(code)
        self.code: TextErrorCode = code


def read_text(data: bytes) -> LetterText:
    try:
        # utf-8-sig drops a byte order mark that some editors add.
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise TextError("not_utf8") from None
    if "\x00" in text:
        raise TextError("not_utf8")

    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = unicodedata.normalize("NFC", text).strip()
    if not text:
        raise TextError("no_text")
    if len(text) > MAX_CHARACTERS:
        raise TextError("too_much_text")

    return LetterText(source="text", text=text, page_count=None, pages_without_text=[])
