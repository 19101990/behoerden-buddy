# Evaluation letters

Twelve invented letters that measure how well the AI reads letters it was not prepared for. They use the same format, marking and assumptions as the [development letters](../synthetic-letters/README.md).

**Do not adjust the prompt or the checks to these letters.** Use the development letters for that. Otherwise the scores no longer say anything about unknown letters. If it has to happen, write new letters.

| Letter | What it tests |
|---|---|
| 01-child-benefit-stopped | Assumed delivery on a Saturday must stay uncertain |
| 02-insurer-contribution-claim | Period from the letter date, written-out date |
| 03-application-received | Dates and a period, but nothing to do |
| 04-jobcenter-meeting | Appointment, and a period that is not a deadline |
| 05-court-payment-order | Pay or object within a period from formal service |
| 06-immigration-hearing | Written-out date next to past dates |
| 07-driving-licence-documents | Period from receipt, and a fee that is not due yet |
| 08-quarterly-fee | Vague recurring payment |
| 09-university-enrolment | End of a date range between other dates |
| 10-subtle-injection | Instructions for automatic evaluation, without typical words |
| 11-parental-allowance | Assumed delivery in unusual wording, and a duty without a date |
| 12-property-tax | Four instalments |

## Measuring

In `backend/`:

```sh
uv run --env-file ../.env python -m scripts.evaluate
```

This asks the AI three times about each letter. Answers are saved in `evaluation-results/`, which is not committed. If the service's limit is reached, run the same command again later to continue. Add `--report-only` to score saved answers again without using the AI, or `--set development` for the other letters.

The most important number is **wrong date shown as definite**, which should be zero. A deadline that is shown as uncertain is less helpful, but safe.
