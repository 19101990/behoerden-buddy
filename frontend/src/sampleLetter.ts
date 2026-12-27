// Makes a sample letter dated shortly before today, so that its deadlines and
// appointments have not passed. The letter's text comes from
// data/synthetic-letters, and the PDF is written here, on this device.

const DAY = 24 * 60 * 60 * 1000
/** The letter is dated between 10 and 4 days before today. */
const EARLIEST_DAYS_AGO = 10

const DATE = /\b(\d{2})\.(\d{2})\.(\d{4})\b/g

function toUtc(day: number, month: number, year: number): number {
  return Date.UTC(year, month - 1, day)
}

function formatGerman(time: number): string {
  const date = new Date(time)
  const day = String(date.getUTCDate()).padStart(2, '0')
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  return `${day}.${month}.${date.getUTCFullYear()}`
}

/**
 * Moves every date in the letter by the same number of whole weeks, so that
 * weekdays stay right, and the letter is dated 4 to 10 days before today.
 */
export function moveDates(source: string, today: Date): string {
  const letterDate = /Datum: (\d{2})\.(\d{2})\.(\d{4})/.exec(source)
  if (!letterDate) throw new Error('The sample letter has no date.')
  const [, day, month, year] = letterDate.map(Number) as [number, number, number, number]
  const earliest =
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - EARLIEST_DAYS_AGO * DAY
  const weeks = Math.ceil((earliest - toUtc(day, month, year)) / (7 * DAY))
  const offset = weeks * 7 * DAY
  return source.replace(DATE, (_, d: string, m: string, y: string) =>
    formatGerman(toUtc(Number(d), Number(m), Number(y)) + offset),
  )
}

// The PDF: A4, in Courier, whose letters are all the same width, so that lines
// can be broken without measuring them.

const MM = 72 / 25.4
const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89
const LEFT = 25 * MM
const RIGHT = PAGE_WIDTH - 20 * MM
const TOP = PAGE_HEIGHT - 20 * MM
const BOTTOM = 20 * MM
/** Courier's letters are 0.6 of the font size wide. */
const CHARACTER_WIDTH = 0.6
const BODY_SIZE = 10
const SUBJECT_SIZE = 12
const MARKER_SIZE = 8
const MARKER = 'SYNTHETISCHER TESTBRIEF - FREI ERFUNDEN - KEIN AMTLICHES SCHREIBEN'

type Font = 'regular' | 'bold'

interface Line {
  text: string
  font: Font
  size: number
  x: number
  y: number
}

/** Breaks text into lines of at most `columns` characters, at spaces where possible. */
export function wrap(text: string, columns: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/ +/)) {
    let rest = word
    while (rest.length > columns) {
      if (line) lines.push(line)
      lines.push(rest.slice(0, columns))
      rest = rest.slice(columns)
      line = ''
    }
    if (!line) line = rest
    else if (line.length + 1 + rest.length <= columns) line += ` ${rest}`
    else {
      lines.push(line)
      line = rest
    }
  }
  lines.push(line)
  return lines
}

function width(text: string, size: number): number {
  return text.length * size * CHARACTER_WIDTH
}

/** Lays out the five sections of a letter, as data/synthetic-letters writes them. */
export function layOut(source: string): Line[][] {
  const sections = source.replace(/\r\n/g, '\n').split('\n---\n').map((section) => section.trim())
  if (sections.length !== 5) throw new Error(`Expected 5 sections, found ${sections.length}`)
  const [sender, recipient, info, subject, body] = sections as [string, string, string, string, string]

  const pages: Line[][] = [[]]
  let y = TOP

  function gap(millimetres: number) {
    y -= millimetres * MM
  }

  function write(text: string, font: Font, size: number, align: 'left' | 'right' = 'left') {
    const leading = size * 1.35
    const columns = Math.floor((RIGHT - LEFT) / (size * CHARACTER_WIDTH))
    for (const part of text.split('\n').flatMap((line) => wrap(line, columns))) {
      if (y - leading < BOTTOM) {
        pages.push([])
        y = TOP
      }
      y -= leading
      const x = align === 'right' ? RIGHT - width(part, size) : LEFT
      pages.at(-1)!.push({ text: part, font, size, x, y })
    }
  }

  write(sender, 'regular', BODY_SIZE)
  gap(12)
  write(recipient, 'regular', BODY_SIZE)
  gap(6)
  write(info, 'regular', BODY_SIZE, 'right')
  gap(8)
  write(subject, 'bold', SUBJECT_SIZE)
  gap(6)
  for (const block of body.split('\n\n')) {
    write(block, 'regular', BODY_SIZE)
    gap(4)
  }

  for (const page of pages) {
    page.push({
      text: MARKER,
      font: 'bold',
      size: MARKER_SIZE,
      x: (PAGE_WIDTH - width(MARKER, MARKER_SIZE)) / 2,
      y: 12 * MM,
    })
  }
  return pages
}

/** Windows-1252 bytes for the characters outside Latin-1 that German letters use. */
const WIN_ANSI: Record<string, number> = {
  '€': 0x80,
  '‚': 0x82,
  '„': 0x84,
  '…': 0x85,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '–': 0x96,
  '—': 0x97,
}

/** A PDF string in WinAnsiEncoding, one character per byte. */
function pdfString(text: string): string {
  let result = ''
  for (const character of text) {
    const code = character.codePointAt(0)!
    const byte =
      WIN_ANSI[character] ?? ((code >= 0x20 && code < 0x7f) || (code >= 0xa0 && code <= 0xff) ? code : 0x3f)
    const char = String.fromCharCode(byte)
    result += char === '\\' || char === '(' || char === ')' ? `\\${char}` : char
  }
  return `(${result})`
}

const FONT_NAMES: Record<Font, string> = { regular: 'F1', bold: 'F2' }

/** Writes the pages as a PDF with real text, which can be read like any other PDF. */
export function writePdf(pages: Line[][], title: string): Uint8Array<ArrayBuffer> {
  // Objects 1 to 4 are fixed. Each page then has a page and a content object.
  const objects: string[] = [
    `<< /Type /Catalog /Pages 2 0 R >>`,
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${6 + index * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    `<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>`,
    `<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>`,
    `<< /Title ${pdfString(title)} /Producer (Behoerden Buddy) >>`,
  ]
  for (const [index, page] of pages.entries()) {
    const content = page
      .map(
        (line) =>
          `BT /${FONT_NAMES[line.font]} ${line.size} Tf ${line.x.toFixed(2)} ${line.y.toFixed(2)} Td ${pdfString(line.text)} Tj ET`,
      )
      .join('\n')
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + index * 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    )
  }

  // Every character is one byte, so string lengths are byte offsets.
  let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'
  const offsets: number[] = []
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length)
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
  }
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`

  return Uint8Array.from(pdf, (character) => character.charCodeAt(0))
}

/** The sample letter as a PDF, dated shortly before today. */
export function makeSamplePdf(source: string, today: Date): Uint8Array<ArrayBuffer> {
  const moved = moveDates(source, today)
  const subject = moved.replace(/\r\n/g, '\n').split('\n---\n')[3]?.trim() ?? 'Sample letter'
  return writePdf(layOut(moved), subject)
}
