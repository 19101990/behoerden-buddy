from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool

from app.pdf_text import (
    MAX_CHARACTERS,
    MAX_PAGES,
    LetterText,
    PdfError,
    PdfErrorCode,
)
from app.pdf_worker import read_pdf_isolated

MAX_UPLOAD_MB = 5
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
MAX_DISCARD_BYTES = 50 * 1024 * 1024

PDF_MESSAGES: dict[PdfErrorCode, str] = {
    "not_a_pdf": "This file is not a PDF.",
    "unreadable": "This PDF is damaged or cannot be read.",
    "encrypted": "This PDF is password-protected.",
    "too_many_pages": f"This PDF has more than {MAX_PAGES} pages.",
    "too_much_text": f"This PDF has more than {MAX_CHARACTERS:,} characters.",
    "too_complex": "This PDF takes too long to read.",
    "no_text": "No text was found. Scanned letters are not supported yet.",
}

router = APIRouter()


def error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(status_code, detail={"code": code, "message": message})


async def read_body(request: Request) -> bytes:
    """Read the upload into memory, keeping at most MAX_UPLOAD_BYTES.

    Form uploads are avoided because larger ones are written to a temporary file.
    """
    body = bytearray()
    received = 0
    async for chunk in request.stream():
        received += len(chunk)
        if received <= MAX_UPLOAD_BYTES:
            body += chunk
            continue
        # Discard the rest instead of hanging up, so that the sender gets the
        # error message rather than a broken connection. Give up eventually.
        body.clear()
        if received > MAX_DISCARD_BYTES:
            break

    if received > MAX_UPLOAD_BYTES:
        raise error(413, "too_large", f"This file is larger than {MAX_UPLOAD_MB} MB.")
    return bytes(body)


@router.post(
    "/letters",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/pdf": {"schema": {"type": "string", "format": "binary"}}
            },
        }
    },
)
async def upload_letter(request: Request, response: Response) -> LetterText:
    """Read a PDF letter and return its text. Nothing is stored."""
    data = await read_body(request)
    media_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if media_type != "application/pdf":
        raise error(415, "unsupported_type", "Only PDF files are supported.")

    try:
        letter = await run_in_threadpool(read_pdf_isolated, data)
    except PdfError as exc:
        raise error(422, exc.code, PDF_MESSAGES[exc.code]) from None

    response.headers["Cache-Control"] = "no-store"
    return letter
