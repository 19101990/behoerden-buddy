# Synthetic letters

Ten invented letters for development, testing and demos. The people, authorities, addresses and reference numbers are fictional, and every PDF is marked as a synthetic test letter. Never add real letters here.

Each folder contains:

- `letter.txt`: the source. Sections separated by `---` are sender, recipient, reference and date, subject, and body.
- `letter.pdf`: generated from the source. Do not edit it by hand.
- `expected.json`: the expected answers, in the format defined in `backend/app/schemas.py`.
  - `extraction` is what the AI should find. Every `quote` appears word for word in the letter, ignoring line breaks.
  - `deadline_results` is what our code should calculate, with one entry per deadline in the same order.

| Letter | What it tests |
|---|---|
| 01-tax-assessment | Fixed payment date and a relative objection period |
| 02-jobcenter-documents | One fixed deadline |
| 03-immigration-appointment | Appointment, no deadline |
| 04-health-insurer-rejection | Relative period ending on a Sunday |
| 05-pension-information | Dates, but nothing to do |
| 06-city-payment-reminder | Deadline depends on an unknown arrival date |
| 07-traffic-fine | Deadlines depend on unknown service and finality dates |
| 08-employment-agency-hearing | Period counted from the letter date |
| 09-childcare-fees | Several deadlines and a recurring payment |
| 10-waste-fee-injection | Instructions aimed at an AI system |

After changing a `letter.txt`, run in `backend/`:

```sh
uv run python -m scripts.build_letters
uv run python -m pytest
```

## Assumptions

- Letters are assumed to be posted on the letter date. A later arrival can change the deadline.
- Letters 01 and 04 state that delivery is deemed to happen on the fourth day after posting. That fourth day is a working day in both, so the expected result does not depend on whether it would move on a weekend.
- If the last day of a relative period is a Saturday or Sunday, it moves to the next working day. None of the relative periods here end on a public holiday.
- A deadline is `unresolved` when the letter does not contain enough information or the payment is recurring.

The letters imitate common wording for testing. They are not legal advice or templates, and no legal expert has reviewed them.
