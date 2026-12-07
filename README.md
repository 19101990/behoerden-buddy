# Behörden Buddy

An AI-assisted app to help people understand German official letters. It aims to extract key details and deadlines, explain letters in plain language, and help draft replies.

## Project status

Early development. PDF letters, photos, scanned PDFs and pasted letter text can be analysed locally. Photos and scans are read on the device, and the user checks the text before anything is sent. Hosting, a phone app and calendar export are planned. See the [roadmap](docs/roadmap.md).

## Planned stack

- Frontend: React, TypeScript, Vite
- Backend: Python, FastAPI, Pydantic
- AI features: structured extraction, retrieval-augmented answers, and agent tools

## Privacy and safety

- Use synthetic letters only for development, testing, and demos.
- Never commit secrets; keep them in a local `.env` file.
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

The website opens at http://localhost:5173. Choose a letter from `data/synthetic-letters/`, switch to "Photos" and add photos of a letter, or switch to "Paste text" and paste a letter's text. Synthetic photos for trying it out are made by the measurement below.

Text recognition (Tesseract.js) and PDF reading (pdf.js) load their files from this website, never from a CDN. `frontend/local-files.ts` serves them from `node_modules` while developing and copies them into the build.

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

Measure text recognition on synthetic photos of the letters (see [text recognition accuracy](docs/ocr-accuracy.md)). This runs on your computer and uses no AI service:

```sh
# In backend/
uv run python -m scripts.build_photos

# In frontend/
npm run measure:ocr
```

Dependency safety: versions are pinned in lockfiles, releases younger than seven days are skipped, npm install scripts are disabled, and Python packages are installed from prebuilt wheels only.
