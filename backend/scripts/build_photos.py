"""Render the synthetic letters as phone-like photos, to measure text recognition.

The photos are written to evaluation-results/ocr-photos, which is not committed.
They are the same on every run. Run in backend/:

    uv run python -m scripts.build_photos
"""

import math
import random
import textwrap
from collections.abc import Callable
from pathlib import Path

import reportlab
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

from scripts.build_letters import LETTER_SETS, MARKER, read_sections

OUTPUT_DIR = Path(__file__).resolve().parents[2] / "evaluation-results" / "ocr-photos"
FONTS = Path(reportlab.__file__).parent / "fonts"

# A4 at 200 dots per inch, which is what a phone photo of a page gives.
DPI = 200
WIDTH, HEIGHT = round(210 / 25.4 * DPI), round(297 / 25.4 * DPI)


def points(value: float) -> int:
    return round(value * DPI / 72)


def mm(value: float) -> int:
    return round(value / 25.4 * DPI)


REGULAR = ImageFont.truetype(str(FONTS / "Vera.ttf"), points(10.5))
BOLD = ImageFont.truetype(str(FONTS / "VeraBd.ttf"), points(12))
SMALL_BOLD = ImageFont.truetype(str(FONTS / "VeraBd.ttf"), points(8))
LEADING = points(14)
LEFT, RIGHT, TOP = mm(25), WIDTH - mm(20), mm(20)


def wrap(text: str, font: ImageFont.FreeTypeFont) -> list[str]:
    """Wraps each line to the width of the text area, as the PDFs do."""
    lines: list[str] = []
    for line in text.splitlines():
        if not line.strip():
            lines.append("")
            continue
        # Start from a rough guess and shorten until it fits.
        for width in range(120, 10, -1):
            wrapped = textwrap.wrap(line, width)
            if all(font.getlength(part) <= RIGHT - LEFT for part in wrapped):
                lines += wrapped
                break
    return lines


def render_page(source: str) -> Image.Image:
    sender, recipient, info, subject, body = read_sections(source)
    page = Image.new("L", (WIDTH, HEIGHT), 255)
    draw = ImageDraw.Draw(page)
    y = TOP

    def write(text: str, font: ImageFont.FreeTypeFont, right: bool = False) -> None:
        nonlocal y
        for line in wrap(text, font):
            x = RIGHT - font.getlength(line) if right else LEFT
            draw.text((x, y), line, font=font, fill=20)
            y += LEADING

    write(sender, REGULAR)
    y += mm(12)
    write(recipient, REGULAR)
    y += mm(6)
    write(info, REGULAR, right=True)
    y += mm(8)
    write(subject, BOLD)
    y += mm(6)
    for block in body.split("\n\n"):
        write(block, REGULAR)
        y += mm(4)
    marker_x = (WIDTH - SMALL_BOLD.getlength(MARKER)) / 2
    draw.text((marker_x, HEIGHT - mm(12)), MARKER, font=SMALL_BOLD, fill=20)
    return page


def on_table(page: Image.Image, rng: random.Random, tilt: float) -> Image.Image:
    """Puts the page on a darker surface, turned and seen slightly from the side."""
    margin = mm(12)
    photo = Image.new("L", (WIDTH + 2 * margin, HEIGHT + 2 * margin), 110)
    photo.paste(page, (margin, margin))
    photo = photo.rotate(tilt, resample=Image.Resampling.BICUBIC, fillcolor=110)
    # The top of the page is a little further away than the bottom.
    shrink = WIDTH * rng.uniform(0.02, 0.04)
    w, h = photo.size
    corners = [(shrink, 0), (w - shrink, 0), (w, h), (0, h)]
    return photo.transform(
        photo.size,
        Image.Transform.PERSPECTIVE,
        perspective(corners, [(0, 0), (w, 0), (w, h), (0, h)]),
        resample=Image.Resampling.BICUBIC,
        fillcolor=110,
    )


def perspective(
    target: list[tuple[float, float]], source: list[tuple[float, float]]
) -> list[float]:
    """The coefficients that map the target corners to the source corners."""
    rows: list[list[float]] = []
    values: list[float] = []
    for (x, y), (u, v) in zip(target, source, strict=True):
        rows.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        rows.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        values += [u, v]
    return solve(rows, values)


def solve(rows: list[list[float]], values: list[float]) -> list[float]:
    """Gaussian elimination for the 8 by 8 system above."""
    n = len(values)
    matrix = [row[:] + [value] for row, value in zip(rows, values, strict=True)]
    for column in range(n):
        pivot = max(range(column, n), key=lambda r: abs(matrix[r][column]))
        matrix[column], matrix[pivot] = matrix[pivot], matrix[column]
        for r in range(n):
            if r != column:
                factor = matrix[r][column] / matrix[column][column]
                pairs = zip(matrix[r], matrix[column], strict=True)
                matrix[r] = [a - factor * b for a, b in pairs]
    return [matrix[r][n] / matrix[r][r] for r in range(n)]


def shadow(photo: Image.Image, rng: random.Random) -> Image.Image:
    """Darkens one side, as a hand or phone does over the page."""
    w, h = photo.size
    angle = rng.uniform(0, 2 * math.pi)
    dx, dy = math.cos(angle), math.sin(angle)
    darkest = rng.uniform(0.4, 0.55)
    span = abs(dx) * w + abs(dy) * h
    offset = min(0, dx * w) + min(0, dy * h)
    small = Image.new("L", (64, 64))
    small.putdata(
        [
            round(
                255
                * (
                    darkest
                    + (1 - darkest)
                    * ((dx * x * w / 63 + dy * y * h / 63 - offset) / span)
                )
            )
            for y in range(64)
            for x in range(64)
        ]
    )
    light = small.resize(photo.size, Image.Resampling.BILINEAR)
    return Image.composite(photo, Image.new("L", photo.size, 0), light)


def noise(photo: Image.Image, rng: random.Random) -> Image.Image:
    """Adds sensor grain of up to about 12 levels either way."""
    grain = Image.frombytes("L", photo.size, rng.randbytes(photo.width * photo.height))
    grain = grain.point(lambda value: 128 + (value - 128) // 10)
    return ImageChops.add(photo, grain, scale=1.0, offset=-128)


Condition = Callable[[Image.Image, random.Random], tuple[Image.Image, int]]

CONDITIONS: dict[str, Condition] = {
    "clean": lambda page, rng: (page, 90),
    "tilted": lambda page, rng: (
        on_table(page, rng, rng.choice([-1, 1]) * rng.uniform(2, 5)),
        85,
    ),
    "shadow": lambda page, rng: (shadow(page, rng), 85),
    "blurred": lambda page, rng: (page.filter(ImageFilter.GaussianBlur(1.6)), 85),
    # A photo from further away, or a cheap camera: half the resolution.
    "low-resolution": lambda page, rng: (page.resize((WIDTH // 2, HEIGHT // 2)), 75),
    "everything": lambda page, rng: (
        noise(
            shadow(on_table(page, rng, rng.uniform(-4, 4)), rng).filter(
                ImageFilter.GaussianBlur(1)
            ),
            rng,
        ),
        70,
    ),
}


def main() -> None:
    for set_name, folder in LETTER_SETS.items():
        for source in sorted(folder.glob("*/letter.txt")):
            page = render_page(source.read_text(encoding="utf-8"))
            target = OUTPUT_DIR / set_name / source.parent.name
            target.mkdir(parents=True, exist_ok=True)
            for name, condition in CONDITIONS.items():
                # The same photo on every run, but different for each letter.
                rng = random.Random(f"{source.parent.name}/{name}")
                photo, quality = condition(page, rng)
                photo.convert("RGB").save(target / f"{name}.jpg", quality=quality)
            print(f"Built {set_name}/{source.parent.name}")


if __name__ == "__main__":
    main()
