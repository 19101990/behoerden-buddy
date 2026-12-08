"""Read PDFs in a separate process, which can be stopped if a file takes too long.

A tiny malicious PDF can keep the parser busy for a long time, and a thread
cannot be stopped from outside. Data only passes through pipes, never files.
"""

import os
import subprocess
import sys
import threading
from pathlib import Path

from pydantic import BaseModel, TypeAdapter, ValidationError

from app.pdf_text import LetterText, PdfError, PdfErrorCode, read_pdf

TIMEOUT_SECONDS = 10
MAX_PARALLEL = 2

BACKEND_DIR = Path(__file__).resolve().parents[1]
_slots = threading.BoundedSemaphore(MAX_PARALLEL)


class PdfFailure(BaseModel):
    error: PdfErrorCode


_Result: TypeAdapter[LetterText | PdfFailure] = TypeAdapter(LetterText | PdfFailure)


def worker_environment() -> dict[str, str]:
    # The parser handles untrusted files, so it gets none of the server's secrets.
    # Python needs SYSTEMROOT to start on Windows.
    env = {key: os.environ[key] for key in ("SYSTEMROOT",) if key in os.environ}
    # Hosts such as Vercel may install packages outside the interpreter's own
    # folders, so the worker looks for them where this process found them.
    env["PYTHONPATH"] = os.pathsep.join(path for path in sys.path if path)
    return env


def read_pdf_isolated(data: bytes) -> LetterText:
    with _slots:
        try:
            process = subprocess.run(
                [sys.executable, "-m", "app.pdf_worker"],
                input=data,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,  # Messages may quote the letter.
                cwd=BACKEND_DIR,
                env=worker_environment(),
                timeout=TIMEOUT_SECONDS,
            )
        except subprocess.TimeoutExpired:
            raise PdfError("too_complex") from None

    if process.returncode != 0:
        raise PdfError("unreadable")
    try:
        result = _Result.validate_json(process.stdout)
    except ValidationError:
        raise PdfError("unreadable") from None
    if isinstance(result, PdfFailure):
        raise PdfError(result.error)
    return result


def main() -> None:
    result: LetterText | PdfFailure
    try:
        result = read_pdf(sys.stdin.buffer.read())
    except PdfError as exc:
        result = PdfFailure(error=exc.code)
    sys.stdout.buffer.write(result.model_dump_json().encode())


if __name__ == "__main__":
    main()
