// Reads PDFs in the browser, to find scans and turn their pages into images.
// The scan stays on this device, like a photo.
import { getDocument, GlobalWorkerOptions, type PDFDocumentLoadingTask } from 'pdfjs-dist'

// Served by local-files.ts, like the text-recognition files.
GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs'

/** About 300 dpi for an A4 page, which text recognition reads well. */
const LONG_SIDE = 3000

async function open(file: Blob): Promise<PDFDocumentLoadingTask> {
  return getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    wasmUrl: '/pdfjs/wasm/',
    iccUrl: '/pdfjs/iccs/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    // The file is untrusted: no forms or fonts from it are used, and nothing
    // else is loaded. pdf.js 6 no longer runs code from fonts at all.
    enableXfa: false,
    disableFontFace: true,
    useSystemFonts: false,
  })
}

export interface PdfInfo {
  pageCount: number
  pagesWithText: number
}

/** Counts the pages with a text layer, or returns null if the PDF cannot be read here. */
export async function inspectPdf(file: Blob): Promise<PdfInfo | null> {
  let task: PDFDocumentLoadingTask | undefined
  try {
    task = await open(file)
    const pdf = await task.promise
    let pagesWithText = 0
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      if (content.items.some((item) => 'str' in item && item.str.trim())) pagesWithText += 1
      page.cleanup()
    }
    return { pageCount: pdf.numPages, pagesWithText }
  } catch {
    // The backend explains what is wrong with the file when it is sent.
    return null
  } finally {
    await task?.destroy()
  }
}

/** Draws each page as a PNG image, in order. */
export async function renderPages(file: File): Promise<File[]> {
  const task = await open(file)
  try {
    const pdf = await task.promise
    const images: File[] = []
    const base = file.name.replace(/\.pdf$/i, '')
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const size = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: LONG_SIDE / Math.max(size.width, size.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, viewport, background: 'white' }).promise
      page.cleanup()
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('The page could not be drawn.')
      images.push(new File([blob], `${base}, page ${number}.png`, { type: 'image/png' }))
    }
    return images
  } finally {
    await task.destroy()
  }
}
