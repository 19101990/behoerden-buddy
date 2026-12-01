"""Generate the synthetic letter PDFs from their text sources."""

from html import escape
from io import BytesIO
from pathlib import Path

from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
LETTERS_DIR = DATA_DIR / "synthetic-letters"
LETTER_SETS = {
    "development": LETTERS_DIR,
    # Only for measuring. Do not adjust the prompt to these letters.
    "evaluation": DATA_DIR / "evaluation-letters",
}
MARKER = "SYNTHETISCHER TESTBRIEF - FREI ERFUNDEN - KEIN AMTLICHES SCHREIBEN"

BODY = ParagraphStyle("body", fontName="Helvetica", fontSize=10.5, leading=14)
INFO = ParagraphStyle("info", parent=BODY, alignment=TA_RIGHT)
SUBJECT = ParagraphStyle("subject", parent=BODY, fontName="Helvetica-Bold", fontSize=12)


def read_sections(source: str) -> list[str]:
    sections = [section.strip() for section in source.split("\n---\n")]
    if len(sections) != 5:
        raise ValueError(f"Expected 5 sections, found {len(sections)}")
    return sections


def paragraph(text: str, style: ParagraphStyle) -> Paragraph:
    return Paragraph("<br/>".join(escape(line) for line in text.splitlines()), style)


def draw_marker(canvas: Canvas, _document: SimpleDocTemplate) -> None:
    canvas.saveState()
    canvas.setFont("Helvetica-Bold", 8)
    canvas.drawCentredString(A4[0] / 2, 12 * mm, MARKER)
    canvas.restoreState()


def render_letter(source: str) -> bytes:
    sender, recipient, info, subject, body = read_sections(source)
    story = [
        paragraph(sender, BODY),
        Spacer(1, 12 * mm),
        paragraph(recipient, BODY),
        Spacer(1, 6 * mm),
        paragraph(info, INFO),
        Spacer(1, 8 * mm),
        paragraph(subject, SUBJECT),
        Spacer(1, 6 * mm),
    ]
    for block in body.split("\n\n"):
        story += [paragraph(block, BODY), Spacer(1, 4 * mm)]

    buffer = BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=25 * mm,
        rightMargin=20 * mm,
        topMargin=20 * mm,
        bottomMargin=20 * mm,
        title=subject,
        author="Synthetic test data",
        invariant=1,
    )
    document.build(story, onFirstPage=draw_marker, onLaterPages=draw_marker)
    return buffer.getvalue()


def main() -> None:
    for folder in LETTER_SETS.values():
        for source in sorted(folder.glob("*/letter.txt")):
            pdf = render_letter(source.read_text(encoding="utf-8"))
            source.with_suffix(".pdf").write_bytes(pdf)
            print(f"Built {folder.name}/{source.parent.name}")


if __name__ == "__main__":
    main()
