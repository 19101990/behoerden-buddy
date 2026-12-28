"""Translate a letter into English, passage by passage.

The translation is only shown to the reader. It is never evidence: findings are
always checked against the German text. It is a request of its own, so a slow or
failed translation never holds up or stops an analysis.
"""

import re

from pydantic import BaseModel

from app.ai import LetterModel, ModelError
from app.evidence import SENTENCE_END
from app.personal_data import HiddenText, restore

# Longer letters are not translated, because the answer would not fit.
MAX_TRANSLATED_CHARACTERS = 12_000
# Lines at least this long were probably wrapped in the middle of a sentence.
# Shorter ones, such as the lines of an address, stand alone.
WRAPPED_LINE = 50
SENTENCE_FINISHED = re.compile(r"[.!?:;]$")
# "Organisa-" at the end of a line, followed by "tionen".
SPLIT_WORD = re.compile(r"(?<=[a-zäöüß])-$")


class TranslatedPassage(BaseModel):
    german: str
    english: str


def split_passages(text: str) -> list[str]:
    """Split a letter into its lines of letterhead and address, and its sentences."""
    blocks: list[str] = []
    block = ""
    previous = ""
    for line in (line.strip() for line in text.splitlines()):
        continues = (
            block
            and line
            and len(previous) >= WRAPPED_LINE
            and not SENTENCE_FINISHED.search(previous)
        )
        if continues and SPLIT_WORD.search(block) and line[0].islower():
            block = block[:-1] + line
        elif continues:
            block += " " + line
        else:
            if block:
                blocks.append(block)
            block = line
        previous = line
    if block:
        blocks.append(block)
    return [
        sentence
        for block in blocks
        for sentence in SENTENCE_END.split(" ".join(block.split()))
        if sentence
    ]


async def translate_letter(
    model: LetterModel, text: str, hidden: HiddenText | None
) -> list[TranslatedPassage] | None:
    """The letter in English, or None if it could not be translated.

    `text` is what the AI may see: with personal details hidden, if they are.
    """
    if len(text) > MAX_TRANSLATED_CHARACTERS:
        return None
    passages = split_passages(text)
    if not passages:
        return None
    try:
        english = await model.translate(passages)
    except ModelError:
        return None
    details = hidden.details if hidden else {}
    return [
        TranslatedPassage(german=restore(german, details), english=restore(en, details))
        for german, en in zip(passages, english, strict=True)
    ]
