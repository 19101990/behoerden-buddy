# Behörden Buddy

An AI-assisted app to help people understand German official letters. It aims to extract key details and deadlines, explain letters in plain language, and help draft replies.

## Project status

Early development. The first milestone is uploading a letter and displaying its extracted details.

## Planned stack

- Frontend: React, TypeScript, Vite
- Backend: Python, FastAPI, Pydantic
- AI features: structured extraction, retrieval-augmented answers, and agent tools

## Privacy and safety

- Use synthetic letters only for development, testing, and demos.
- Never commit secrets; keep them in a local `.env` file.
- Require explicit user approval before saving drafts or creating calendar entries.