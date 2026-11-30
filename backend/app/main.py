from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel

from app import letters

app = FastAPI(title="Behörden Buddy API")
app.include_router(letters.router)


class HealthResponse(BaseModel):
    status: Literal["ok"]


@app.get("/health")
def health() -> HealthResponse:
    return HealthResponse(status="ok")
