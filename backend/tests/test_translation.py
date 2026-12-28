import asyncio

from app.ai import ModelError
from app.personal_data import hide_personal_data
from app.translation import (
    MAX_TRANSLATED_CHARACTERS,
    split_passages,
    translate_letter,
)

LETTER = """\
Stadt Musterstadt
Frau
Erika Beispiel
Testweg 5
Sehr geehrte Frau Beispiel,
die Gebühr für die Organisation Ihres Antrags beträgt 70,00 EUR und ist bis zum
16.10.2026 zu zahlen. Bitte geben Sie das Aktenzeichen an. Die Organisa-
tion übernimmt die Stadt.
Mit freundlichen Grüßen
"""


class FakeModel:
    def __init__(self, error: bool = False) -> None:
        self.error = error
        self.passages: list[str] = []

    async def translate(self, passages: list[str]) -> list[str]:
        self.passages = passages
        if self.error:
            raise ModelError("rate_limited")
        return [f"EN {passage}" for passage in passages]


def test_letterhead_lines_stand_alone_and_sentences_are_joined() -> None:
    assert split_passages(LETTER) == [
        "Stadt Musterstadt",
        "Frau",
        "Erika Beispiel",
        "Testweg 5",
        "Sehr geehrte Frau Beispiel,",
        "die Gebühr für die Organisation Ihres Antrags beträgt 70,00 EUR und ist bis"
        " zum 16.10.2026 zu zahlen.",
        "Bitte geben Sie das Aktenzeichen an.",
        "Die Organisation übernimmt die Stadt.",
        "Mit freundlichen Grüßen",
    ]


def test_each_passage_is_paired_with_its_translation() -> None:
    model = FakeModel()
    result = asyncio.run(translate_letter(model, LETTER, None))
    assert result is not None
    assert result[1].german == "Frau"
    assert result[1].english == "EN Frau"
    assert len(result) == len(model.passages)


def test_hidden_details_are_translated_as_placeholders_and_put_back() -> None:
    model = FakeModel()
    hidden = hide_personal_data(LETTER)
    result = asyncio.run(translate_letter(model, hidden.text, hidden))

    assert "Erika" not in " ".join(model.passages)
    assert "[Name 1]" in model.passages
    assert result is not None
    assert result[2].german == "Erika Beispiel"
    assert result[2].english == "EN Erika Beispiel"


def test_a_failed_translation_gives_none() -> None:
    assert asyncio.run(translate_letter(FakeModel(error=True), LETTER, None)) is None


def test_long_letters_are_not_translated() -> None:
    model = FakeModel()
    text = "Satz. " * (MAX_TRANSLATED_CHARACTERS // 6 + 1)
    assert asyncio.run(translate_letter(model, text, None)) is None
    assert model.passages == []
