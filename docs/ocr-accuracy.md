# Text recognition accuracy

Photos and scanned PDFs are read on the device with Tesseract.js (version 7, German model `best_int`). Misread digits are the most dangerous mistake, because a wrong date or amount looks just as believable as the right one. So this measurement counts how often dates, amounts and IBANs are read correctly, and especially how often they are **wrong without being flagged**.

## How it is measured

1. `backend/scripts/build_photos.py` renders all 48 synthetic letters (40 development, 8 evaluation) as A4 pages at 200 dpi, like a phone photo, in six conditions:

   | Condition | What it imitates |
   |---|---|
   | Clean | A flat, evenly lit page |
   | Tilted | Turned by 2 to 5 degrees and seen slightly from the side, on a dark table |
   | Shadow | One side darkened to 40 to 55 % brightness, as by a hand or phone |
   | Blurred | Slightly out of focus (Gaussian blur of 1.6 pixels) |
   | Low resolution | Half the resolution, as from further away |
   | Everything | Tilted, shadowed, slightly blurred, with sensor grain and strong JPEG compression |

   The photos are the same on every run and are not committed.

2. `frontend/scripts/measure-ocr.ts` prepares each photo as the website does, reads it with the same Tesseract version and model, and finds the dates, amounts and IBANs with the same code that highlights them for the user (`src/marks.ts`). They are compared with the letter's source text.

Each value in the letter counts once:

- **Read correctly**: the same value was found, without a warning.
- **Flagged**: a value with a warning, such as a date that does not exist or a comma instead of a point. The user is asked to check it against the photo.
- **Missing**: a value in the letter that was not read correctly.
- **Wrong, not flagged**: a value that looks valid but is not in the letter. Only the user's own comparison with the photo can catch it.

## Results, 7 December 2026

288 photos. Only the synthetic letters contain no IBANs, so this measures dates and amounts.

### Before the changes below

| Photo | Read correctly | Flagged | Missing | **Wrong, not flagged** | Warned as hard to read |
|---|---|---|---|---|---|
| Clean | 100 % (187 of 187) | 0 | 0 | 0 | 0 |
| Tilted | 98.9 % | 2 | 2 | 0 | 0 |
| Shadow | 62.0 % | 2 | 71 | 1 | 1 |
| Blurred | 100 % | 0 | 0 | 0 | 0 |
| Low resolution | 100 % | 0 | 0 | 0 | 0 |
| Everything | 95.7 % | 1 | 8 | 2 | 19 |
| **All** | **92.8 %** (1041 of 1122) | 5 | 81 | **3** | 20 |

These numbers already include the first change below. Without it, two more wrong dates were not flagged.

The three values that were wrong and not flagged:

| Letter | Photo | In the letter | Read as |
|---|---|---|---|
| 04 | Everything | Datum: 14.09.2026 | 24.09.2028 |
| 08 | Shadow | 318,20 EUR | 18,20 EUR |
| 25 | Everything | bis zum 30.06.2027 | bis zum 20.06.2027 |

### Changes

1. **Two-digit years are flagged.** In a shadow, "28.02.2027" was read as "28.02.20", and "22.01.2027" as "22.01.20". Both look like valid dates with a short year. Official letters write the year in full, so a two-digit year is now flagged. None of the 48 letters is affected.
2. **The lighting is evened out before reading** (`src/lighting.ts`). Tesseract turns the photo into black and white with one threshold for the whole page, so text in a shadow is lost. Each pixel is now divided by the brightness of the paper around it.

### After the changes

| Photo | Read correctly | Flagged | Missing | **Wrong, not flagged** | Warned as hard to read |
|---|---|---|---|---|---|
| Clean | 100 % | 0 | 0 | 0 | 0 |
| Tilted | 98.9 % | 2 | 2 | 0 | 0 |
| Shadow | 100 % | 0 | 0 | 0 | 0 |
| Blurred | 100 % | 0 | 0 | 0 | 0 |
| Low resolution | 100 % | 0 | 0 | 0 | 0 |
| Everything | 100 % | 0 | 0 | 0 | 0 |
| **All** | **99.8 %** (1120 of 1122) | 2 | 2 | **0** | 0 |

The two values that were not read correctly were both flagged: "30, November 2026" and "15,02,2027", with commas instead of points. Reading took 1.4 seconds per photo (median) on a developer laptop, and at most about 3 seconds.

**This is not a fair test.** The lighting step was designed after seeing these photos, and the synthetic shadow is a smooth gradient, which is the easiest kind for this method. Real shadows often have sharp edges.

## What this does not show

- Real photos and real phones. Real letters have other fonts, logos, stamps, folds, glare and handwriting.
- Sharp-edged shadows, curved pages, glare, and pages photographed sideways. Upside-down pages are read again turned round, but sideways ones are not.
- Scans stored as JPEG 2000 or JBIG2. Their decoders are served, but not measured.
- IBANs. No synthetic letter contains one. Their check digits catch nearly every misread character.
- Wrong digits that still form a valid value, like 30.06.2027 read as 20.06.2027, cannot be detected from the format. This is why the user must compare each marked value with the photo before anything is sent, and why the results page repeats this warning.

## Running it

In `backend/`:

```sh
uv run python -m scripts.build_photos
```

Then in `frontend/` (takes about 7 minutes):

```sh
npm run measure:ocr
npm run measure:ocr -- --as-before   # without evening out the lighting
```

The results are saved in `evaluation-results/`.
