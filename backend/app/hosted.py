"""Entry point on Vercel, where the backend is served under /api.

Vercel passes requests on with their full path, such as /api/health. Locally the
Vite dev server removes /api instead, so the routes in app.main have no prefix.
"""

from fastapi import FastAPI

from app.main import app as api

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/api", api)
