"""Compare analysed letters with the expected answers."""

from collections import Counter
from collections.abc import Callable, Hashable, Iterable
from dataclasses import dataclass, field

from app.analysis import LetterAnalysis
from app.schemas import (
    CalculatedDeadline,
    Deadline,
    DeadlineResult,
    LetterExtraction,
    Schema,
)


class ExpectedLetter(Schema):
    description: str
    extraction: LetterExtraction
    deadline_results: list[DeadlineResult]


@dataclass
class Counts:
    """How well a group of findings matches."""

    correct: int = 0
    missed: int = 0
    extra: int = 0

    def add(self, other: "Counts") -> None:
        self.correct += other.correct
        self.missed += other.missed
        self.extra += other.extra


@dataclass
class DeadlineScore:
    # The right date, or rightly uncertain.
    correct: int = 0
    # The right date with the wrong kind, such as payment instead of objection.
    wrong_kind: int = 0
    # Should have a date, but is shown as uncertain. Safe, but less helpful.
    uncertain: int = 0
    # Not reported at all.
    missed: int = 0
    # Shown as a definite date, but not a real deadline. The worst mistake.
    wrong_dates: list[str] = field(default_factory=list)
    # Shown as uncertain, but not a real deadline.
    extra_uncertain: int = 0


@dataclass
class LetterScore:
    deadlines: DeadlineScore
    groups: dict[str, Counts]


def compare(expected: Iterable[Hashable], found: Iterable[Hashable]) -> Counts:
    want, got = Counter(expected), Counter(found)
    return Counts(
        correct=(want & got).total(),
        missed=(want - got).total(),
        extra=(got - want).total(),
    )


def split(
    deadlines: list[Deadline], results: list[DeadlineResult]
) -> tuple[Counter[tuple[str, str]], Counter[str]]:
    """Count definite dates by kind and date, and uncertain deadlines by kind."""
    dated: Counter[tuple[str, str]] = Counter()
    uncertain: Counter[str] = Counter()
    for deadline, result in zip(deadlines, results, strict=True):
        if isinstance(result, CalculatedDeadline):
            dated[deadline.kind, result.due_date.isoformat()] += 1
        else:
            uncertain[deadline.kind] += 1
    return dated, uncertain


def score_deadlines(expected: ExpectedLetter, found: LetterAnalysis) -> DeadlineScore:
    want, want_uncertain = split(
        expected.extraction.deadlines, expected.deadline_results
    )
    # One deadline can be reported twice, so repeated dates count once.
    got, got_uncertain = split(found.extraction.deadlines, found.deadline_results)
    got = Counter(dict.fromkeys(got, 1))

    score = DeadlineScore()
    score.correct = (want & got).total()
    missing, surplus = want - got, got - want

    for kind, date in list(missing):
        match = next((item for item in surplus if item[1] == date), None)
        if match:
            score.wrong_kind += 1
            del missing[kind, date], surplus[match]
    score.wrong_dates = sorted(f"{kind} {date}" for kind, date in surplus)

    rightly_uncertain = want_uncertain & got_uncertain
    score.correct += rightly_uncertain.total()
    left_uncertain = got_uncertain - rightly_uncertain
    for kind, _date in missing.elements():
        if left_uncertain[kind] > 0:
            left_uncertain[kind] -= 1
            score.uncertain += 1
        else:
            score.missed += 1
    score.missed += (want_uncertain - rightly_uncertain).total()
    score.extra_uncertain = (+left_uncertain).total()
    return score


def score_letter(expected: ExpectedLetter, found: LetterAnalysis) -> LetterScore:
    want, got = expected.extraction, found.extraction
    # What the user sees as unconfirmed is not counted as a finding.
    hidden = set(found.unverified)

    def items(
        extraction: LetterExtraction, group: str, key: Callable[[object], Hashable]
    ) -> list[Hashable]:
        return [
            key(item)
            for index, item in enumerate(getattr(extraction, group))
            if extraction is want or f"{group}.{index}" not in hidden
        ]

    keys: dict[str, Callable[..., Hashable]] = {
        "actions": lambda item: (item.kind, item.required),
        "amounts": lambda item: (item.kind, item.value, item.currency),
        "appointments": lambda item: (item.date, item.time),
    }
    groups = {
        group: compare(items(want, group, key), items(got, group, key))
        for group, key in keys.items()
    }
    for name in ("sender", "reference", "letter_date", "subject"):
        wanted, reported = getattr(want, name), getattr(got, name)
        groups[name] = compare(
            [wanted.value] if wanted else [],
            [reported.value] if reported and name not in hidden else [],
        )
    return LetterScore(deadlines=score_deadlines(expected, found), groups=groups)
