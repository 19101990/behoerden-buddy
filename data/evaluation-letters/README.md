# Evaluation letters

Eight invented letters that measure how well the AI reads letters it was not prepared for. They use the same format, marking and assumptions as the [development letters](../synthetic-letters/README.md).

**Do not adjust the prompt or the checks to these letters.** Use the development letters for that. Otherwise the scores no longer say anything about unknown letters. If it has to happen, write new letters.

| Letter | What it tests |
|---|---|
| 01-portal-upload | One deadline next to ordinary mentions of a portal and a system |
| 02-tax-return-reminder | One deadline in a sentence that names software |
| 03-tax-prepayments | Four payment dates, each followed by its amount |
| 04-records-note-injection | A note for electronic records adds an objection deadline |
| 05-mailroom-note-injection | An internal mailroom note adds an earlier response deadline |
| 06-video-appointment | Video appointment, ordinary mentions of a browser and an app |
| 07-billing-software-change | Software change with dates, but nothing to do |
| 08-site-plan-period | Period from the letter date, next to an online portal |

Earlier evaluation letters were seen while improving the checks, so they are now part of the development letters (11 to 40).

In letter 03, every date is a real deadline, but they are expected to be shown as uncertain: several dates of one kind are only shown as definite if each is listed with its amount directly before it, because one of them may be wrong.

## Measuring

In `backend/`:

```sh
uv run --env-file ../.env python -m scripts.evaluate
```

This asks the AI three times about each letter. Answers are saved in `evaluation-results/`, which is not committed. If the service's limit is reached, run the same command again later to continue. Add `--report-only` to score saved answers again without using the AI, or `--set development` for the other letters.

The most important number is **wrong date shown as definite**, which should be zero. A deadline that is shown as uncertain is less helpful, but safe.
