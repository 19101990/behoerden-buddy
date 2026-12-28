# Behörden Buddy

An AI-assisted app to help people understand German official letters. It aims to extract key details and deadlines, explain letters in plain language, and help draft replies.

## Project status

Early development. PDF letters, photos, scanned PDFs and pasted letter text can be analysed. Photos and scans are read on the device, and the user checks the text before anything is sent. Names, addresses, IBANs and tax numbers are hidden from the AI by default. The results show the letter and every quote in English too. The app can be installed on a phone, and photos can be taken with its camera. Deadlines and appointments can be added to a calendar. See the [roadmap](docs/roadmap.md).

Try the public demo at https://behoerden-buddy.vercel.app/ with one of its sample letters, or with your own made-up letter. Never use real letters: their text is sent to an AI service.

## Planned stack

- Frontend: React, TypeScript, Vite
- Backend: Python, FastAPI, Pydantic
- AI features: structured extraction, retrieval-augmented answers, and agent tools

## Privacy and safety

- Use synthetic letters only for development, testing, and demos.
- Never commit secrets; keep them in a local `.env` file.
- Hide personal data from the AI by default. The user can turn this off.
- Check every finding against the German letter. The English translation is only shown, never used as evidence.
- Require explicit user approval before saving drafts or creating calendar entries.

## Local development

Requirements: [uv](https://docs.astral.sh/uv/), Python 3.13 and Node.js 24 with npm 11.

On Windows with Smart App Control, install Python from [python.org](https://www.python.org/downloads/). The unsigned builds that uv downloads may be blocked.

Copy `.env.example` to `.env` in the repository root. To analyse letters, set `AI_MODEL` and, for a hosted service, `AI_API_KEY`. Everything else works without them.

The letter's text is sent to the configured AI service, so use synthetic letters only.

Install the website packages once, and again when they change:

```sh
cd frontend
npm ci
```

Then start the backend and website together from the repository root. Press Ctrl+C to stop both.

```sh
node dev.mjs
```

The website opens at http://localhost:5173. Choose a letter from `data/synthetic-letters/`, switch to "Photos" and add photos of a letter, or switch to "Text" and paste a letter's text. Synthetic photos for trying it out are made by the measurement below.

Text recognition (Tesseract.js) and PDF reading (pdf.js) load their files from this website, never from a CDN. `frontend/local-files.ts` serves them from `node_modules` while developing and copies them into the build.

The app can be installed on a phone. Its service worker ([`frontend/sw/sw.ts`](frontend/sw/sw.ts)) runs only in the build, not with `npm run dev`. To try it, run `npm run build` and `npm run preview` in `frontend/`. The service worker:

- keeps the app's own files when a new version is installed, and the text-recognition and PDF files the first time they are used, so that the app opens without a connection;
- never keeps letters, analyses or the sample letters;
- waits with a new version until the user chooses "Reload";
- passes PDFs and photos shared from other apps (Android only) to the page without storing them.

After changing the logo, draw the app icons again with `npm run make:icons` in `frontend/`.

To start them separately instead, start the backend:

```sh
cd backend
uv sync --locked
uv run --env-file ../.env python -m uvicorn app.main:app --reload
```

To analyse a synthetic letter without the website, run in `backend/` while the backend is running (in PowerShell, use `curl.exe`):

```sh
curl -H "Content-Type: application/pdf" --data-binary "@../data/synthetic-letters/02-jobcenter-documents/letter.pdf" http://127.0.0.1:8000/letters/analysis
```

Plain text works too. Send it as UTF-8 with `Content-Type: text/plain`. The response's `source` is `"text"` instead of `"pdf"`, and `page_count` is `null`:

```sh
curl -H "Content-Type: text/plain; charset=utf-8" --data-binary "@letter.txt" http://127.0.0.1:8000/letters/analysis
```

Add `?hide_personal_data=true` to hide the recipient's name and address, IBANs and tax numbers from the AI, as the website does by default ([`backend/app/personal_data.py`](backend/app/personal_data.py)). They are replaced by placeholders such as `[Name 1]` and put back into the AI's answer by the backend. The response's `hidden` lists the kinds that were found.

To get the letter in English, send it the same way to `/letters/translation` ([`backend/app/translation.py`](backend/app/translation.py)). The response's `translation` lists the German passages with their translations, or is `null` if the letter could not be translated. The website sends both requests at the same time, so the results do not wait for the translation. `?hide_personal_data=true` works there too.

In a second terminal, start the frontend:

```sh
cd frontend
npm run dev
```

Run the checks:

```sh
# In backend/
uv run python -m pytest
uv run python -m ruff check .
uv run python -m ruff format --check .

# In frontend/
npm test
npm run build
```

Measure the configured AI on the [evaluation letters](data/evaluation-letters/README.md). This uses the AI service's allowance:

```sh
# In backend/
uv run --env-file ../.env python -m scripts.evaluate
```

Add `--hide-personal-data` to measure with personal details hidden, as the website sends letters by default. Its answers are saved separately.

Measure text recognition on synthetic photos of the letters (see [text recognition accuracy](docs/ocr-accuracy.md)). This runs on your computer and uses no AI service:

```sh
# In backend/
uv run python -m scripts.build_photos

# In frontend/
npm run measure:ocr
```

Dependency safety: versions are pinned in lockfiles, releases younger than seven days are skipped, npm install scripts are disabled, and Python packages are installed from prebuilt wheels only.

## Hosting

The demo runs on Vercel as one project with two parts, set up in [`vercel.json`](vercel.json):

- The website is built from `frontend/` and serves everything except `/api`.
- The backend runs from `backend/` in Frankfurt (`fra1`) and answers `/api/...`. Vercel passes the full path on, so [`app/hosted.py`](backend/app/hosted.py) serves the backend under `/api`. Locally, the Vite dev server removes `/api` instead.

Every push to `main` is deployed to production, and every other branch gets a preview. Previews need a Vercel login (Vercel's default deployment protection). Production is public.

What the demo relies on:

- **AI settings.** `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` and `AI_ANSWER_FORMAT` are set in the Vercel project, not in a file. Use a token that can only use Workers AI. Changes take effect after a redeploy.
- **No costs.** The Cloudflare account is on the free Workers plan without a payment method. When the daily allowance is used up, analysis stops until the next day and the website says so. Each letter uses two AI requests, one for the analysis and one for the translation.
- **Sample letters.** The website build copies the text of three letters from `data/synthetic-letters/` to `/samples/` (listed in [`frontend/src/samples.ts`](frontend/src/samples.ts)). When one is chosen, the page moves its dates by whole weeks so that it is dated 4 to 10 days before the visit, and makes it into a PDF ([`frontend/src/sampleLetter.ts`](frontend/src/sampleLetter.ts)).
- **Upload size.** Vercel refuses requests over 4.5 MB, so PDFs are limited to 4 MB.
- **No letters in logs.** The backend writes no letter text to the logs, and Vercel's request logs show only the method, path and status.

Vercel installs the backend's packages with uv from `uv.lock`. Whether it also keeps to prebuilt wheels only is not documented. All current packages are available as wheels.
