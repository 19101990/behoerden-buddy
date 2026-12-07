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

## Planned

| Phase | Branch | What it adds | Status |
|---|---|---|---|
| 1 | `feature/letter-text-input` | Analyse text as well as PDFs. This is the base for photos. | Done |
| 2 | `feature/image-upload` | Photos and scanned PDFs, read on the device | Done |
| 3 | `feature/hosting` | A protected online version for testers | Not started |
| 4 | `feature/pwa` | Install on a phone | Not started |
| 5 | `feature/camera-capture` | Take photos with the phone camera | Not started |
| 6 | `feature/calendar-export` | Add deadlines and appointments to a calendar | Not started |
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

- Testers need an invite code, and each code can be revoked.
- Daily limits per code and in total keep costs below the AI service's allowance.
- A notice says to use made-up letters only and explains what is sent where.
- Letter text is never logged.
- The host is chosen after a test deploy. A host in the EU is preferred.

### 4. Installable app

- A manifest and icons.
- A service worker caches the app and the text-recognition files, but never letters or analyses.
- An "update available" prompt.
- On Android, PDFs and photos can be shared to the app from other apps.

### 5. Camera

A "Take photo" button that adds one page at a time. A live camera view with edge detection follows only if plain photos are read badly.

### 6. Calendar

- An `.ics` file is built in the browser, with reminders 7 days and 1 day before each date.
- The user approves each entry.
- Uncertain dates must be confirmed or corrected before they can be exported.
- Before release, deadline calculation must take German public holidays into account.

### 7. Before real letters

Real letters may only be used once all of these are in place:

- An AI service that does not train on letters and keeps them briefly or not at all, preferably in the EU.
- Optional hiding of names, addresses, IBANs and tax numbers before sending.
- A fix for the hidden notes that still produce wrong definite dates (see [accuracy](accuracy.md)).

## Later

- Explain the letter in plain language.
- Draft replies.
- History of letters, kept on the device only.
- Answers from official sources.
- Accessibility review and a "not legal advice" notice.
