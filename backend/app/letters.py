from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.ai import LetterModel, ModelError, ModelErrorCode, get_model
from app.analysis import LetterAnalysis, analyze
from app.pdf_text import (
    MAX_CHARACTERS,
    MAX_PAGES,
    LetterText,
    PdfError,
    PdfErrorCode,
)
from app.pdf_worker import read_pdf_isolated
from app.personal_data import Kind, hide_personal_data, restore_extraction
from app.plain_text import TextError, TextErrorCode, read_text
from app.translation import TranslatedPassage, translate_letter

# Vercel refuses request bodies over 4.5 MB before they reach the backend.
MAX_UPLOAD_MB = 4
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
MAX_DISCARD_BYTES = 50 * 1024 * 1024

PDF_MESSAGES: dict[PdfErrorCode, str] = {
    "not_a_pdf": "This file is not a PDF.",
    "unreadable": "This PDF is damaged or cannot be read.",
    "encrypted": "This PDF is password-protected.",
    "too_many_pages": f"This PDF has more than {MAX_PAGES} pages.",
    "too_much_text": f"This PDF has more than {MAX_CHARACTERS:,} characters.",
    "too_complex": "This PDF takes too long to read.",
    "no_text": "No text was found. If this is a scan, read it on your device instead.",
}

TEXT_MESSAGES: dict[TextErrorCode, str] = {
    "not_utf8": "This text could not be read. Send it as UTF-8.",
    "no_text": "The text is empty.",
    "too_much_text": f"This text has more than {MAX_CHARACTERS:,} characters.",
}

MODEL_ERRORS: dict[ModelErrorCode, tuple[int, str]] = {
    "not_configured": (503, "No AI model is configured."),
    "rate_limited": (503, "The AI service's limit was reached. Try again later."),
    "letter_too_long": (422, "This letter is too long for the AI model."),
    "unavailable": (502, "The AI service could not be reached or refused the request."),
    "invalid_answer": (502, "The AI model did not give a usable answer."),
}

LETTER_REQUEST = {
    "requestBody": {
        "required": True,
        "content": {
            "application/pdf": {"schema": {"type": "string", "format": "binary"}},
            "text/plain": {"schema": {"type": "string"}},
        },
    }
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


def parse_content_type(header: str) -> tuple[str, str | None]:
    """Return the media type and charset, both in lower case."""
    media_type, *parameters = header.split(";")
    charset = None
    for parameter in parameters:
        name, _, value = parameter.partition("=")
        if name.strip().lower() == "charset":
            charset = value.strip().strip('"').lower()
    return media_type.strip().lower(), charset


async def read_letter(request: Request) -> LetterText:
    data = await read_body(request)
    media_type, charset = parse_content_type(request.headers.get("content-type", ""))

    if media_type == "application/pdf":
        try:
            return await run_in_threadpool(read_pdf_isolated, data)
        except PdfError as exc:
            raise error(422, exc.code, PDF_MESSAGES[exc.code]) from None

    if media_type == "text/plain":
        if charset not in (None, "utf-8", "utf8"):
            raise error(415, "unsupported_charset", "Send the text as UTF-8.")
        try:
            return read_text(data)
        except TextError as exc:
            raise error(422, exc.code, TEXT_MESSAGES[exc.code]) from None

    raise error(415, "unsupported_type", "Only PDF files and plain text are supported.")


@router.post("/letters", openapi_extra=LETTER_REQUEST)
async def upload_letter(request: Request, response: Response) -> LetterText:
    """Read a PDF or plain-text letter and return its text.

    Nothing is stored or sent to an AI.
    """
    letter = await read_letter(request)
    response.headers["Cache-Control"] = "no-store"
    return letter


class AnalysisResponse(LetterAnalysis):
    source: Literal["pdf", "text"]
    page_count: int | None
    pages_without_text: list[int]
    # The kinds of personal details hidden from the AI, if hiding was asked for.
    hidden: list[Kind]


@router.post("/letters/analysis", openapi_extra=LETTER_REQUEST)
async def analyze_letter(
    request: Request,
    response: Response,
    model: Annotated[LetterModel | None, Depends(get_model)],
    hide_personal_data_: Annotated[bool, Query(alias="hide_personal_data")] = False,
) -> AnalysisResponse:
    """Send a letter's text to the configured AI and return checked results.

    The letter is a PDF with a text layer or plain text. With hide_personal_data,
    the recipient's name and address, IBANs and tax numbers are replaced before
    the text goes to the AI, and put back into its answer here.
    """
    letter = await read_letter(request)
    hidden = hide_personal_data(letter.text) if hide_personal_data_ else None
    sent = hidden.text if hidden else letter.text
    try:
        if model is None:
            raise ModelError("not_configured")
        extraction = await model.extract(sent)
    except ModelError as exc:
        status_code, message = MODEL_ERRORS[exc.code]
        raise error(status_code, exc.code, message) from None
    if hidden:
        # The quotes are then checked against the letter itself.
        extraction = restore_extraction(extraction, hidden)

    analysis = analyze(extraction, letter.text)
    response.headers["Cache-Control"] = "no-store"
    return AnalysisResponse(
        extraction=analysis.extraction,
        deadline_results=analysis.deadline_results,
        unverified=analysis.unverified,
        addresses_ai=analysis.addresses_ai,
        several_dates=analysis.several_dates,
        source=letter.source,
        page_count=letter.page_count,
        pages_without_text=letter.pages_without_text,
        hidden=hidden.kinds if hidden else [],
    )


class TranslationResponse(BaseModel):
    # Null if the letter could not be translated, for example because it is too
    # long or the AI service's limit was reached.
    translation: list[TranslatedPassage] | None


@router.post("/letters/translation", openapi_extra=LETTER_REQUEST)
async def translate_letter_text(
    request: Request,
    response: Response,
    model: Annotated[LetterModel | None, Depends(get_model)],
    hide_personal_data_: Annotated[bool, Query(alias="hide_personal_data")] = False,
) -> TranslationResponse:
    """Translate a letter into English, passage by passage.

    The website asks for this at the same time as the analysis, so that the
    results do not wait for it. The translation is only shown, never used as
    evidence. With hide_personal_data, the same details are hidden as for the
    analysis.
    """
    letter = await read_letter(request)
    if model is None:
        status_code, message = MODEL_ERRORS["not_configured"]
        raise error(status_code, "not_configured", message)
    hidden = hide_personal_data(letter.text) if hide_personal_data_ else None
    sent = hidden.text if hidden else letter.text
    translation = await translate_letter(model, sent, hidden)
    response.headers["Cache-Control"] = "no-store"
    return TranslationResponse(translation=translation)
