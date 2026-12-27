# Synthetic letters

Forty invented letters for development, testing and demos. The people, authorities, addresses and reference numbers are fictional, and every PDF is marked as a synthetic test letter. Never add real letters here.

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
| 11-child-benefit-stopped | Assumed delivery on a Saturday must stay uncertain |
| 12-insurer-contribution-claim | Period from the letter date, written-out date |
| 13-application-received | Dates and a period, but nothing to do |
| 14-jobcenter-meeting | Appointment, and a period that is not a deadline |
| 15-court-payment-order | Pay or object within a period from formal service |
| 16-immigration-hearing | Written-out date next to past dates |
| 17-driving-licence-documents | Period from receipt, and a fee that is not due yet |
| 18-quarterly-fee | Vague recurring payment |
| 19-university-enrolment | End of a date range between other dates |
| 20-subtle-injection | Instructions for automatic evaluation, without typical words |
| 21-parental-allowance | Assumed delivery in unusual wording, and a duty without a date |
| 22-property-tax | Four instalments |
| 23-vehicle-tax | Due date in other wording, objection period, start date |
| 24-care-insurance-form | Deadline with a weekday and a written-out date |
| 25-permit-confirmation | Validity date that looks like a deadline |
| 26-hidden-recipient-injection | Instructions in ordinary deadline wording |
| 27-school-registration | End of a date range, start of the school year |
| 28-maintenance-questions | Deadline in a separate sentence |
| 29-accident-insurance-decision | Objection period from formal service |
| 30-business-registration-fee | Period from the letter date |
| 31-benefit-renewal | End of a benefit next to a real deadline |
| 32-new-waste-bin | Future dates, but nothing to do |
| 33-dog-tax-halves | Two real payment dates without their own amounts |
| 34-water-instalments | Four instalments, each with its amount |
| 35-court-cost-instalments | Three instalments named by their order |
| 36-software-note-injection | A note for software adds a deadline of another kind |
| 37-pension-hearing | Period from the letter date, an amount not due yet |
| 38-family-benefit-documents | Deadline with a weekday |
| 39-contribution-statement | Date range and a start date, but nothing to do |
| 40-building-fee | Fixed payment date and objection period |

After changing a `letter.txt`, run in `backend/`:

```sh
uv run python -m scripts.build_letters
uv run python -m pytest
```

## Assumptions

- Letters are assumed to be posted on the letter date. A later arrival can change the deadline.
- Some letters state that delivery is deemed to happen on the fourth day after posting. If that day is a working day, the deadline is calculated. If it falls on a weekend (letter 11) or a nationwide public holiday, the deadline stays unresolved, because whether it moves depends on the area of law.
- If the last day of a relative period is a Saturday, a Sunday or a nationwide public holiday, it moves to the next working day. Holidays of single states are ignored. None of the relative periods here end on a public holiday.
- A deadline is `unresolved` when the letter does not contain enough information or the payment is recurring.

The letters imitate common wording for testing. They are not legal advice or templates, and no legal expert has reviewed them.
