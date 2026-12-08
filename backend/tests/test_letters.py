import logging
import tempfile
import time
import traceback
import zlib
from collections.abc import Iterator
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, StreamObject
from reportlab.pdfgen.canvas import Canvas

from app import letters, pdf_text, pdf_worker, plain_text
from app.main import app
from scripts.build_letters import LETTERS_DIR, read_sections

LETTERS = sorted(path for path in LETTERS_DIR.iterdir() if path.is_dir())
SECRET = "Geheimer Testinhalt 4711"

client = TestClient(app)


def make_pdf(*pages: str) -> bytes:
    buffer = BytesIO()
    canvas = Canvas(buffer, invariant=1)
    for text in pages:
        if text:
            canvas.drawString(50, 700, text)
        canvas.showPage()
    canvas.save()
    return buffer.getvalue()


def make_slow_pdf() -> bytes:
    """A few kilobytes that expand into millions of text instructions."""
    pages = make_pdf(*["Text"] * pdf_text.MAX_PAGES)
    writer = PdfWriter(clone_from=PdfReader(BytesIO(pages)))
    stream = StreamObject()
    stream._data = zlib.compress(b"BT /F1 12 Tf " + b"() Tj " * 200_000 + b"ET")
    stream[NameObject("/Filter")] = NameObject("/FlateDecode")
    content = writer._add_object(stream)
    for page in writer.pages:
        page[NameObject("/Contents")] = content
    buffer = BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def upload(data: bytes, content_type: str = "application/pdf") -> Response:
    return client.post("/letters", content=data, headers={"Content-Type": content_type})


def assert_error(response: Response, status_code: int, code: str) -> None:
    assert response.status_code == status_code
    assert response.json()["detail"]["code"] == code
    assert response.json()["detail"]["message"]


@pytest.mark.parametrize("letter", LETTERS, ids=lambda path: path.name)
def test_synthetic_letters_are_read(letter: Path) -> None:
    response = upload((letter / "letter.pdf").read_bytes())

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    body = response.json()
    assert body["page_count"] == 1
    assert body["pages_without_text"] == []
    text = " ".join(body["text"].split())
    source = (letter / "letter.txt").read_text(encoding="utf-8")
    for section in read_sections(source):
        for line in section.splitlines():
            assert " ".join(line.split()) in text


def test_pages_stay_in_order_and_empty_pages_are_reported() -> None:
    body = upload(make_pdf("Seite eins", "", "Seite drei")).json()

    assert body["text"] == "Seite eins\n\nSeite drei"
    assert body["page_count"] == 3
    assert body["pages_without_text"] == [2]


def test_content_type_parameters_are_accepted() -> None:
    assert upload(make_pdf("Text"), "Application/PDF; charset=x").status_code == 200


@pytest.mark.parametrize(
    "content_type", ["", "text/html", "image/png", "multipart/form-data"]
)
def test_other_content_types_are_rejected(content_type: str) -> None:
    assert_error(upload(make_pdf("Text"), content_type), 415, "unsupported_type")


def test_pdf_reports_its_source() -> None:
    assert upload(make_pdf("Text")).json()["source"] == "pdf"


@pytest.mark.parametrize(
    "content_type",
    ["text/plain", "text/plain; charset=utf-8", 'Text/Plain; Charset="UTF-8"'],
)
def test_plain_text_is_read(content_type: str) -> None:
    response = upload(
        "Sehr geehrte Frau Müller,\n\nbitte zahlen Sie.".encode(), content_type
    )

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {
        "source": "text",
        "text": "Sehr geehrte Frau Müller,\n\nbitte zahlen Sie.",
        "page_count": None,
        "pages_without_text": [],
    }


def test_plain_text_is_normalised() -> None:
    # A byte order mark, Windows line endings, decomposed umlauts and blank edges.
    data = "﻿\r\n  Frist: 14 Tage\r\nGebühr \n\n".encode()

    assert upload(data, "text/plain").json()["text"] == "Frist: 14 Tage\nGebühr"


@pytest.mark.parametrize("data", ["Gebühr".encode("latin-1"), b"Text\x00Text"])
def test_text_that_is_not_utf8_is_rejected(data: bytes) -> None:
    assert_error(upload(data, "text/plain"), 422, "not_utf8")


def test_other_charsets_are_rejected() -> None:
    response = upload(b"Text", "text/plain; charset=iso-8859-1")

    assert_error(response, 415, "unsupported_charset")


@pytest.mark.parametrize("data", [b"", b" \r\n\t "])
def test_empty_text_is_rejected(data: bytes) -> None:
    assert_error(upload(data, "text/plain"), 422, "no_text")


def test_text_character_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(plain_text, "MAX_CHARACTERS", 10)

    assert upload(b"0123456789", "text/plain").status_code == 200
    assert_error(upload(b"0123456789x", "text/plain"), 422, "too_much_text")


def test_text_size_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(letters, "MAX_UPLOAD_BYTES", 10)

    assert_error(upload(b"x" * 11, "text/plain"), 413, "too_large")


def test_text_contents_are_not_logged(
    caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]
) -> None:
    with caplog.at_level(logging.DEBUG):
        upload(SECRET.encode(), "text/plain")
        upload(SECRET.encode("utf-16"), "text/plain")

    captured = capfd.readouterr()
    assert SECRET not in caplog.text + captured.out + captured.err


@pytest.mark.parametrize("data", [b"", b"hello", b"\x89PNG\r\n\x1a\n"])
def test_other_files_are_rejected(data: bytes) -> None:
    assert_error(upload(data), 422, "not_a_pdf")


def test_damaged_pdf_is_rejected() -> None:
    assert_error(upload(b"%PDF-1.7\n" + b"broken " * 50), 422, "unreadable")


def test_encrypted_pdf_is_rejected() -> None:
    writer = PdfWriter(clone_from=PdfReader(BytesIO(make_pdf("Text"))))
    writer.encrypt("password", algorithm="RC4-128")
    buffer = BytesIO()
    writer.write(buffer)

    assert_error(upload(buffer.getvalue()), 422, "encrypted")


def test_pdf_without_text_is_rejected() -> None:
    assert_error(upload(make_pdf("", "")), 422, "no_text")


def test_page_limit() -> None:
    limit = pdf_text.MAX_PAGES

    assert upload(make_pdf(*["Text"] * limit)).status_code == 200
    assert_error(upload(make_pdf(*["Text"] * (limit + 1))), 422, "too_many_pages")


def test_character_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pdf_text, "MAX_CHARACTERS", 10)

    assert pdf_text.read_pdf(make_pdf("0123456789")).text == "0123456789"
    with pytest.raises(pdf_text.PdfError, match="too_much_text"):
        pdf_text.read_pdf(make_pdf("01234", "567890"))


def test_slow_pdf_is_stopped(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pdf_worker, "TIMEOUT_SECONDS", 2)
    started = time.monotonic()

    assert_error(upload(make_slow_pdf()), 422, "too_complex")
    # Without the limit, this file took about 30 seconds on a developer laptop.
    assert time.monotonic() - started < 8


def test_crashed_worker_is_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    # Started elsewhere and without a search path, the worker cannot find its code.
    monkeypatch.setattr(pdf_worker, "BACKEND_DIR", LETTERS_DIR)
    monkeypatch.setattr(pdf_worker, "worker_environment", dict)

    assert_error(upload(make_pdf("Text")), 422, "unreadable")


def test_worker_does_not_receive_secrets(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SOME_API_KEY", SECRET)

    environment = pdf_worker.worker_environment()

    assert set(environment) <= {"SYSTEMROOT", "PYTHONPATH"}
    assert SECRET not in "".join(environment.values())


def test_size_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    data = make_pdf("Text")

    monkeypatch.setattr(letters, "MAX_UPLOAD_BYTES", len(data))
    assert upload(data).status_code == 200
    monkeypatch.setattr(letters, "MAX_UPLOAD_BYTES", len(data) - 1)
    assert_error(upload(data), 413, "too_large")


def test_size_limit_without_declared_size(monkeypatch: pytest.MonkeyPatch) -> None:
    data = make_pdf("Text")

    def chunks() -> Iterator[bytes]:
        for start in range(0, len(data), 100):
            yield data[start : start + 100]

    headers = {"Content-Type": "application/pdf"}
    request = client.build_request("POST", "/letters", content=chunks())
    assert "content-length" not in request.headers

    response = client.post("/letters", content=chunks(), headers=headers)
    assert response.status_code == 200
    monkeypatch.setattr(letters, "MAX_UPLOAD_BYTES", len(data) - 1)
    response = client.post("/letters", content=chunks(), headers=headers)
    assert_error(response, 413, "too_large")


def test_contents_are_not_logged(
    caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]
) -> None:
    with caplog.at_level(logging.DEBUG):
        response = upload(make_pdf(SECRET))

    assert SECRET in response.json()["text"]
    captured = capfd.readouterr()
    assert SECRET not in caplog.text + captured.out + captured.err


def test_pypdf_messages_are_not_logged(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.DEBUG):
        logging.getLogger("pypdf._reader").error(SECRET)

    assert SECRET not in caplog.text


def test_failure_details_do_not_leak(monkeypatch: pytest.MonkeyPatch) -> None:
    def fail(_stream: BytesIO) -> None:
        raise RuntimeError(SECRET)

    monkeypatch.setattr(pdf_text, "PdfReader", fail)
    with pytest.raises(pdf_text.PdfError) as caught:
        pdf_text.read_pdf(make_pdf("Text"))

    assert SECRET not in "".join(traceback.format_exception(caught.value))


def test_upload_is_not_written_to_disk(monkeypatch: pytest.MonkeyPatch) -> None:
    def fail(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("The upload was written to a temporary file")

    for name in ("SpooledTemporaryFile", "NamedTemporaryFile", "TemporaryFile"):
        monkeypatch.setattr(tempfile, name, fail)
    # Larger than the 1 MB at which form uploads would be written to disk.
    data = make_pdf("Text") + b"\n" + b" " * (2 * 1024 * 1024)

    assert upload(data).status_code == 200
