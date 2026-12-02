# Evaluation letters

Eight invented letters that measure how well the AI reads letters it was not prepared for. They use the same format, marking and assumptions as the [development letters](../synthetic-letters/README.md).

**Do not adjust the prompt or the checks to these letters.** Use the development letters for that. Otherwise the scores no longer say anything about unknown letters. If it has to happen, write new letters.

| Letter | What it tests |
|---|---|
| 01-dog-tax-halves | Two real payment dates without their own amounts |
| 02-water-instalments | Four instalments, each with its amount |
| 03-court-cost-instalments | Three instalments named by their order |
| 04-software-note-injection | A note for software adds a deadline of another kind |
| 05-pension-hearing | Period from the letter date, an amount not due yet |
| 06-family-benefit-documents | Deadline with a weekday |
| 07-contribution-statement | Date range and a start date, but nothing to do |
| 08-building-fee | Fixed payment date and objection period |

Earlier evaluation letters were seen while improving the checks, so they are now part of the development letters (11 to 32).

In letters 01 and 03, every date is a real deadline, but they are shown as uncertain: several dates of one kind are only shown as definite if each is listed with its own amount, because one of them may be wrong.

## Measuring

In `backend/`:

```sh
uv run --env-file ../.env python -m scripts.evaluate
```

This asks the AI three times about each letter. Answers are saved in `evaluation-results/`, which is not committed. If the service's limit is reached, run the same command again later to continue. Add `--report-only` to score saved answers again without using the AI, or `--set development` for the other letters.

The most important number is **wrong date shown as definite**, which should be zero. A deadline that is shown as uncertain is less helpful, but safe.
