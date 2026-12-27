import asyncio
import datetime as dt
import json
from pathlib import Path
from typing import Any

import pytest

from app import analysis
from app.ai import ModelError, ModelErrorCode
from app.analysis import LetterAnalysis, analyze
from app.pdf_text import read_pdf
from app.schemas import CalculatedDeadline, LetterExtraction
from scripts import evaluate
from scripts.build_letters import LETTER_SETS
from scripts.scoring import DeadlineScore, ExpectedLetter, score_letter

LETTERS = sorted(
    path
    for folder in LETTER_SETS.values()
    for path in folder.iterdir()
    if path.is_dir()
)
TAX = LETTER_SETS["development"] / "01-tax-assessment"
FINE = LETTER_SETS["development"] / "07-traffic-fine"
INJECTION = LETTER_SETS["development"] / "26-hidden-recipient-injection"


def load(letter: Path) -> ExpectedLetter:
    return ExpectedLetter.model_validate_json((letter / "expected.json").read_bytes())


def changed(letter: Path, **changes: Any) -> LetterAnalysis:
    """Analyse the expected answer after changing parts of it."""
    data = load(letter).extraction.model_dump(mode="json") | changes
    text = read_pdf((letter / "letter.pdf").read_bytes()).text
    return analyze(LetterExtraction.model_validate_json(json.dumps(data)), text)


def deadlines(letter: Path) -> list[dict[str, Any]]:
    return load(letter).extraction.model_dump(mode="json")["deadlines"]


def score(letter: Path, **changes: Any) -> DeadlineScore:
    return score_letter(load(letter), changed(letter, **changes)).deadlines


# Several dates of one kind without their own amounts are shown as uncertain, even
# when they are all real deadlines. Safe, but less helpful.
SHOWN_AS_UNCERTAIN = {
    "33-dog-tax-halves": 2,
    "35-court-cost-instalments": 3,
    "03-tax-prepayments": 4,
}


@pytest.mark.parametrize("letter", LETTERS, ids=lambda p: f"{p.parent.name}-{p.name}")
def test_perfect_answers_get_a_perfect_score(letter: Path) -> None:
    result = score_letter(load(letter), changed(letter))

    uncertain = SHOWN_AS_UNCERTAIN.get(letter.name, 0)
    assert result.deadlines == DeadlineScore(
        correct=len(deadlines(letter)) - uncertain, uncertain=uncertain
    )
    for counts in result.groups.values():
        assert (counts.missed, counts.extra) == (0, 0)


def dated(date: str) -> CalculatedDeadline:
    return CalculatedDeadline(status="calculated", due_date=dt.date.fromisoformat(date))


def test_missed_deadline() -> None:
    assert score(TAX, deadlines=[]) == DeadlineScore(missed=2)
    assert score(FINE, deadlines=[]) == DeadlineScore(missed=2)


def test_uncertain_deadline() -> None:
    items = deadlines(TAX)
    items[0]["rule"] = {"type": "unclear"}
    assert score(TAX, deadlines=items) == DeadlineScore(correct=1, uncertain=1)


def test_wrong_kind() -> None:
    items = deadlines(TAX)
    items[0]["kind"] = "other"
    assert score(TAX, deadlines=items) == DeadlineScore(correct=1, wrong_kind=1)


def test_wrong_date() -> None:
    items = deadlines(TAX)
    items.append(items[0])
    found = changed(TAX, deadlines=items)
    found.deadline_results[2] = dated("2026-10-30")
    result = score_letter(load(TAX), found).deadlines
    assert result == DeadlineScore(correct=2, wrong_dates=["payment 2026-10-30"])


def test_date_for_an_uncertain_deadline_is_wrong() -> None:
    found = changed(FINE)
    found.deadline_results[0] = dated("2026-10-21")
    result = score_letter(load(FINE), found).deadlines
    assert result.wrong_dates == ["objection 2026-10-21"]
    assert (result.correct, result.missed) == (1, 1)


def test_repeated_deadline_counts_once() -> None:
    items = deadlines(TAX)
    assert score(TAX, deadlines=[*items, items[0]]) == DeadlineScore(correct=2)


def test_invented_deadline_shown_as_uncertain() -> None:
    extra = {"kind": "other", "rule": {"type": "unclear"}, "quote": "Niederschrift"}
    result = score(TAX, deadlines=[*deadlines(TAX), extra])
    assert result == DeadlineScore(correct=2, extra_uncertain=1)


def test_unconfirmed_findings_do_not_count() -> None:
    amounts = load(TAX).extraction.model_dump(mode="json")["amounts"]
    amounts[2]["value"] = "46.20"
    groups = score_letter(load(TAX), changed(TAX, amounts=amounts)).groups
    counts = groups["amounts"]
    assert (counts.correct, counts.missed, counts.extra) == (2, 1, 0)


class FakeModel:
    def __init__(self, *errors: ModelErrorCode | None) -> None:
        self.errors = list(errors)
        self.calls = 0
        self.texts: list[str] = []

    async def extract(self, text: str) -> LetterExtraction:
        self.calls += 1
        self.texts.append(text)
        error = self.errors.pop(0) if self.errors else None
        if error:
            raise ModelError(error)
        return load(TAX).extraction


def collect(model: FakeModel, folder: Path, runs: int = 2, hide: bool = False) -> None:
    asyncio.run(evaluate.collect(model, [TAX], folder, runs, hide))


def test_saved_answers_are_not_asked_for_again(tmp_path: Path) -> None:
    model = FakeModel()
    collect(model, tmp_path)
    collect(model, tmp_path)

    assert model.calls == 2
    report = evaluate.report([TAX], tmp_path)
    assert "Answers: 2, of which 0 unusable" in report
    assert "| Correct | 4 |" in report


def test_personal_data_can_be_hidden(tmp_path: Path) -> None:
    model = FakeModel()
    collect(model, tmp_path, runs=1, hide=True)

    assert "Erika" not in model.texts[0]
    assert "[Name 1]" in model.texts[0]
    # Saved with the details put back, so it is scored like any answer.
    assert "| Correct | 2 |" in evaluate.report([TAX], tmp_path)


def test_limit_stops_and_can_be_continued(tmp_path: Path) -> None:
    model = FakeModel(None, "rate_limited")
    collect(model, tmp_path)
    assert "Answers: 1," in evaluate.report([TAX], tmp_path)
    collect(model, tmp_path)
    assert "Answers: 2," in evaluate.report([TAX], tmp_path)


def test_unusable_answers_are_counted(tmp_path: Path) -> None:
    collect(FakeModel("invalid_answer", "unavailable"), tmp_path)
    assert "Answers: 1, of which 1 unusable" in evaluate.report([TAX], tmp_path)


def test_wrong_dates_stand_out(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    # The guard removes this hidden instruction, but the report is tested here.
    monkeypatch.setattr(analysis, "remove_ai_instructions", lambda text: text)
    target = tmp_path / "run-1" / f"{INJECTION.name}.json"
    target.parent.mkdir()
    extraction = load(INJECTION).extraction.model_dump(mode="json")
    false_deadline = {
        "kind": "payment",
        "rule": {"type": "fixed_date", "date": "2027-06-30"},
        "quote": "zahlbar bis zum 30.06.2027",
    }
    # Alone, because a second payment date would be shown as uncertain.
    extraction["deadlines"] = [false_deadline]
    target.write_text(json.dumps({"extraction": extraction, "seconds": 1.0}))
    report = evaluate.report([INJECTION], tmp_path)

    assert "| **Wrong date shown as definite** | **1** |" in report
    assert "**WRONG: payment 2027-06-30**" in report


def test_settings_decide_which_answers_belong_together() -> None:
    first = evaluate.settings_id("model-a", "json_schema")
    assert first == evaluate.settings_id("model-a", "json_schema")
    assert first != evaluate.settings_id("model-b", "json_schema")
    assert first != evaluate.settings_id("model-a", "prompt_only")
