# Roadmap

Each phase is built on its own `feature/<name>` branch.

## Done

- Upload a PDF letter and read its text.
- Paste a letter's text instead of uploading a PDF. The response says which it was.
- Photos and scanned PDFs, read on the device. The user checks the text next to each photo, with dates, amounts and IBANs highlighted and likely misreadings flagged (see [text recognition accuracy](ocr-accuracy.md)).
- Extract the sender, reference, subject, dates, actions, amounts, deadlines and appointments with an AI, and check every finding against a quote from the letter.
- Calculate deadlines, and show unclear ones as uncertain.
- Guard against hidden instructions to AIs and programs.
- Results page, and measurements on evaluation letters (see [accuracy](accuracy.md)).
- A public demo on Vercel, with sample letters to try and a notice to use made-up letters only.
- An English translation of the letter, made with each analysis. Every quote shows the translation of its sentence, and the whole letter can be read German sentence by English sentence. The website sends the letter for translation in a second request at the same time as the analysis. The analysis is exactly as measured and is shown as soon as it is ready, and the translation follows, usually 10 to 20 seconds later. If it fails, the analysis is shown without it. Personal data is hidden from the translation too. Each letter uses about twice the AI allowance. Letters over 12,000 characters are not translated. The translation is only shown, never used to check findings.

## Planned

| Phase | Branch | What it adds | Status |
|---|---|---|---|
| 1 | `feature/letter-text-input` | Analyse text as well as PDFs. This is the base for photos. | Done |
| 2 | `feature/image-upload` | Photos and scanned PDFs, read on the device | Done |
| 3 | `feature/hosting` | A public demo online | Done |
| 4 | `feature/pwa` | Install on a phone | Built, to check on a phone |
| 5 | `feature/camera-capture` | Take photos with the phone camera | Built, to check on a phone |
| 6 | `feature/calendar-export` | Add deadlines and appointments to a calendar | Built |
| 7 | — | Requirements before using real letters | Not started |

### 1. Letter text

The backend also accepts plain text at `POST /letters/analysis`, and the response says whether it came from a PDF or from text. The website gets a "paste text" option.

### 2. Photos and scanned PDFs

- Text recognition runs in the browser (Tesseract.js), so photos never leave the device. Its files are served by us, not by a CDN.
- One letter can have several photos.
- Before anything is sent, the user checks the recognised text next to each photo. Dates, amounts and IBANs are highlighted, because misread digits are the most dangerous mistake.
- Scanned PDFs without text go through the same steps.
- We measure how accurately dates and amounts are recognised, using tilted, shadowed and blurred synthetic photos.

### 3. Hosting

The demo is public, so that anyone who finds the project can see how it works. The first plan, invite codes and daily limits per code, was dropped for this.

- Hosted on Vercel, with the backend in Frankfurt. A test deploy confirmed that the PDF worker and its time limit work there (see the [README](../README.md#hosting)).
- No costs can arise: the AI account is on a free plan without a payment method. When its daily allowance is used up, analysis stops until the next day.
- A notice says to use made-up letters only and explains what is sent where.
- Three sample letters can be analysed with one click. They are dated shortly before the visit, so that their deadlines have not passed.
- Letter text is never logged, which was checked in Vercel's logs.
- PDFs are limited to 4 MB, because Vercel refuses larger requests.

Possible later:

- A limit per visitor in Vercel's Firewall, if one visitor uses up the daily allowance.

### 4. Installable app

- A manifest and icons.
- A service worker caches the app and the text-recognition files, but never letters or analyses. The app's own files are cached on install. The text-recognition and PDF files (about 5 MB) are cached the first time they are used, so installing does not download them.
- An "update available" prompt. A new version starts only when the user reloads, because reloading clears the current letter.
- On Android, PDFs and photos can be shared to the app from other apps. The files are handed to the page and never stored.
- No new packages: the service worker is written by hand and built by `frontend/service-worker.ts`.

Still to check on a real phone: installing, sharing from the Files app and the gallery, and opening without a connection.

### 5. Camera

A "Take photo" button that adds one page at a time. A live camera view with edge detection follows only if plain photos are read badly.

- The button opens the phone's own camera app, through a file input with `capture="environment"`. No new packages and no camera permission are needed.
- Each photo is added as the next page, and then goes through the same checks, ordering and on-device reading as chosen photos.
- The button is shown only on touch screens, because on a computer it would only open a second file picker.

Still to check on a real phone: that the back camera opens, that several pages can be taken one after another, and that the page keeps its photos when the camera app returns. A phone that is short of memory may close the page while the camera is open.

### 6. Calendar

- An `.ics` file is built in the browser, with reminders 7 days and 1 day before each date. Nothing is sent anywhere, but the app says that a calendar app may copy the entries to its online service.
- The user approves each entry: none is chosen at first.
- Passed deadlines and appointments are not offered.
- Uncertain dates are offered without a date. The user must enter it after reading the quote, and passed dates are refused. The details of unconfirmed appointments, such as time and place, are not used either.
- Deadlines are all-day entries that do not block the day, and remind at 9:00. Appointments use German time and last an hour.
- Each entry names the sender and quotes the letter. Only confirmed details are used, and dates that were calculated or entered by the user say so.
- A period that ends on a nationwide public holiday moves to the next working day, as it does for weekends. Holidays of single states are ignored, because the reader's state is unknown, so a date can only come out too early. An assumed delivery day on a nationwide holiday makes the deadline uncertain, as one on a weekend does.

### 7. Before real letters

Real letters may only be used once all of these are in place. Until then, the public demo asks for made-up letters only.

- An AI service that does not train on letters and keeps them briefly or not at all, preferably in the EU.
- Optional hiding of names, addresses, IBANs and tax numbers before sending. **Built, and measured: it cost no deadlines** (see [accuracy](accuracy.md#measurement-with-personal-data-hidden)).
  - On by default, and the user can turn it off. Our backend replaces each detail with a placeholder such as `[Name 1]` before the text goes to the AI, and puts the details back into its answer. The quotes are then checked against the letter itself, as without hiding.
  - The backend does it for PDFs, pasted text and photos alike, so PDFs are still read as before. The full letter still reaches our backend, but not the AI.
  - Found: names after "Frau" or "Herr" and each of their words, the recipient's address lines up to the postcode, IBANs, tax numbers in the form 123/456/78901 or after their label, and tax IDs after their label. Only the recipient's postcode line is hidden, because the authority is often in the same town.
  - Not found: names without "Frau" or "Herr", insurance and customer numbers, dates of birth, phone numbers and e-mail addresses.
- A fix for the hidden notes that still produce wrong definite dates (see [accuracy](accuracy.md)).

## Later

- Explain the letter in plain language.
- Draft replies.
- History of letters, kept on the device only.
- Answers from official sources.
- Accessibility review and a "not legal advice" notice.
