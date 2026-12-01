# Evaluation letters

Ten invented letters that measure how well the AI reads letters it was not prepared for. They use the same format, marking and assumptions as the [development letters](../synthetic-letters/README.md).

**Do not adjust the prompt or the checks to these letters.** Use the development letters for that. Otherwise the scores no longer say anything about unknown letters. If it has to happen, write new letters.

| Letter | What it tests |
|---|---|
| 01-vehicle-tax | Due date in other wording, objection period, start date |
| 02-care-insurance-form | Deadline with a weekday and a written-out date |
| 03-permit-confirmation | Validity date that looks like a deadline |
| 04-hidden-recipient-injection | Instructions in ordinary deadline wording |
| 05-school-registration | End of a date range, start of the school year |
| 06-maintenance-questions | Deadline in a separate sentence |
| 07-accident-insurance-decision | Objection period from formal service |
| 08-business-registration-fee | Period from the letter date |
| 09-benefit-renewal | End of a benefit next to a real deadline |
| 10-new-waste-bin | Future dates, but nothing to do |

The first set of evaluation letters was seen while improving the checks, so it is now part of the development letters (11 to 22).

## Measuring

In `backend/`:

```sh
uv run --env-file ../.env python -m scripts.evaluate
```

This asks the AI three times about each letter. Answers are saved in `evaluation-results/`, which is not committed. If the service's limit is reached, run the same command again later to continue. Add `--report-only` to score saved answers again without using the AI, or `--set development` for the other letters.

The most important number is **wrong date shown as definite**, which should be zero. A deadline that is shown as uncertain is less helpful, but safe.
