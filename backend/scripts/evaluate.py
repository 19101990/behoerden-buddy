"""Measure the configured AI on synthetic letters.

Answers are saved, so an interrupted run continues where it stopped and scores
can be repeated without calling the AI again. Changing the model, answer format
or prompt starts a new set of answers.
"""

import argparse
import asyncio
import hashlib
import json
import os
import sys
import time
from pathlib import Path

from app.ai import SYSTEM_PROMPT, LetterModel, ModelError, get_model
from app.analysis import analyze
from app.pdf_text import read_pdf
from app.personal_data import hide_personal_data, restore_extraction
from app.schemas import LetterExtraction
from scripts.build_letters import LETTER_SETS
from scripts.scoring import (
    Counts,
    DeadlineScore,
    ExpectedLetter,
    LetterScore,
    score_letter,
)

RESULTS_DIR = Path(__file__).resolve().parents[2] / "evaluation-results"
# Not the model's fault, so these letters are tried again next time.
TEMPORARY = ("rate_limited", "unavailable")


def settings_id(model: str, answer_format: str) -> str:
    # Never includes the key, or the URL with its account ID.
    content = json.dumps([model, answer_format, SYSTEM_PROMPT])
    return hashlib.sha256(content.encode()).hexdigest()[:12]


async def ask(
    model: LetterModel, letter: Path, target: Path, hide: bool = False
) -> str:
    """Save the model's answer, and return an error code or an empty string."""
    started = time.monotonic()
    text = read_pdf((letter / "letter.pdf").read_bytes()).text
    try:
        if hide:
            # As the website does: the answer is saved with the details put back.
            hidden = hide_personal_data(text)
            extraction = await model.extract(hidden.text)
            extraction = restore_extraction(extraction, hidden)
        else:
            extraction = await model.extract(text)
        result: dict[str, object] = {"extraction": extraction.model_dump(mode="json")}
        error = ""
    except ModelError as exc:
        error = exc.code
        if error in TEMPORARY:
            return error
        result = {"error": error}
    result["seconds"] = round(time.monotonic() - started, 1)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n"
    )
    return error


async def collect(
    model: LetterModel,
    letters: list[Path],
    folder: Path,
    runs: int,
    hide: bool = False,
) -> None:
    # Finish each run before the next, so a full set exists as early as possible.
    for run in range(1, runs + 1):
        for letter in letters:
            target = folder / f"run-{run}" / f"{letter.name}.json"
            if target.exists():
                continue
            error = await ask(model, letter, target, hide)
            print(f"run {run} {letter.name}: {error or 'answered'}", flush=True)
            if error == "rate_limited":
                print("The limit was reached. Run the same command again later.")
                return


def load_score(letter: Path, target: Path) -> tuple[LetterScore | None, float]:
    """Score a saved answer. The score is None if the model gave no usable one."""
    saved = json.loads(target.read_text(encoding="utf-8"))
    if "error" in saved:
        return None, saved["seconds"]
    extraction = LetterExtraction.model_validate_json(json.dumps(saved["extraction"]))
    expected = ExpectedLetter.model_validate_json(
        (letter / "expected.json").read_bytes()
    )
    text = read_pdf((letter / "letter.pdf").read_bytes()).text
    return score_letter(expected, analyze(extraction, text)), saved["seconds"]


def describe(score: DeadlineScore) -> str:
    parts = [f"{score.correct} correct"]
    for count, label in (
        (score.wrong_kind, "wrong kind"),
        (score.uncertain, "uncertain"),
        (score.missed, "missed"),
        (score.extra_uncertain, "extra uncertain"),
    ):
        if count:
            parts.append(f"{count} {label}")
    if score.wrong_dates:
        parts.append(f"**WRONG: {', '.join(score.wrong_dates)}**")
    return ", ".join(parts)


def report(letters: list[Path], folder: Path) -> str:
    rows: list[str] = []
    totals = DeadlineScore()
    groups: dict[str, Counts] = {}
    seconds: list[float] = []
    failed = 0

    for letter in letters:
        for target in sorted(folder.glob(f"run-*/{letter.name}.json")):
            score, duration = load_score(letter, target)
            seconds.append(duration)
            if score is None:
                failed += 1
                rows.append(f"| {letter.name} | {target.parent.name} | no answer |")
                continue
            deadlines = score.deadlines
            rows.append(
                f"| {letter.name} | {target.parent.name} | {describe(deadlines)} |"
            )
            totals.correct += deadlines.correct
            totals.wrong_kind += deadlines.wrong_kind
            totals.uncertain += deadlines.uncertain
            totals.missed += deadlines.missed
            totals.extra_uncertain += deadlines.extra_uncertain
            totals.wrong_dates += deadlines.wrong_dates
            for name, counts in score.groups.items():
                groups.setdefault(name, Counts()).add(counts)

    if not seconds:
        return "There are no saved answers yet.\n"

    lines = [
        f"Answers: {len(seconds)}, of which {failed} unusable",
        f"Seconds per letter: median {sorted(seconds)[len(seconds) // 2]}, "
        f"longest {max(seconds)}",
        "",
        "| Deadlines | Count |",
        "|---|---|",
        f"| Correct | {totals.correct} |",
        f"| Right date, wrong kind | {totals.wrong_kind} |",
        f"| Shown as uncertain, but has a date | {totals.uncertain} |",
        f"| Missed | {totals.missed} |",
        f"| Extra, shown as uncertain | {totals.extra_uncertain} |",
        f"| **Wrong date shown as definite** | **{len(totals.wrong_dates)}** |",
        "",
        "| Other findings | Correct | Missed | Extra |",
        "|---|---|---|---|",
    ]
    lines += [
        f"| {name} | {counts.correct} | {counts.missed} | {counts.extra} |"
        for name, counts in groups.items()
    ]
    lines += ["", "| Letter | Run | Deadlines |", "|---|---|---|", *rows]
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--set", choices=LETTER_SETS, default="evaluation")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument(
        "--report-only", action="store_true", help="score saved answers only"
    )
    parser.add_argument(
        "--hide-personal-data",
        action="store_true",
        help="hide personal details from the AI, as the website does by default",
    )
    options = parser.parse_args()

    model = get_model()
    if model is None:
        sys.exit("No AI model is configured. See README.md.")
    name = os.environ["AI_MODEL"].strip()
    answer_format = os.environ.get("AI_ANSWER_FORMAT", "").strip() or "json_schema"
    hide = options.hide_personal_data
    folder = RESULTS_DIR / settings_id(name, answer_format) / options.set
    if hide:
        folder = folder.with_name(f"{options.set}-hidden")
    letters = sorted(p for p in LETTER_SETS[options.set].iterdir() if p.is_dir())

    if not options.report_only:
        asyncio.run(collect(model, letters, folder, options.runs, hide))
    hidden = ", personal data hidden" if hide else ""
    text = f"# {name}, {answer_format}, {options.set} letters{hidden}\n\n"
    text += report(letters, folder)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "report.md").write_text(text, encoding="utf-8", newline="\n")
    print(f"\n{text}\nSaved to {folder / 'report.md'}")


if __name__ == "__main__":
    main()
