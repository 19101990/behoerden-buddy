// Text recognition in the browser. Photos never leave the device.
import { createWorker, OEM } from 'tesseract.js'

// Served by ocr-files.ts. Without these paths, Tesseract.js loads its files from a CDN.
const FILES = {
  workerPath: '/ocr/worker.min.js',
  corePath: '/ocr/core',
  langPath: '/ocr/lang',
  // Load the worker from its URL instead of a blob, which a strict
  // Content Security Policy would block.
  workerBlobURL: false,
} as const

export interface OcrProgress {
  /** The page being read, from 0. */
  page: number
  /** 0 to 1 for the whole letter, including loading the engine. */
  progress: number
}

export interface OcrPage {
  text: string
  /** Tesseract's mean confidence for the page, 0 to 100. */
  confidence: number
}

/** Reads the pages in order. Stops early, with an AbortError, when the signal is aborted. */
export async function recognise(
  pages: Blob[],
  signal: AbortSignal,
  onProgress: (progress: OcrProgress) => void,
): Promise<OcrPage[]> {
  let page = 0
  // Loading the engine and language data counts as the first step.
  const steps = pages.length + 1
  const worker = await createWorker('deu', OEM.LSTM_ONLY, {
    ...FILES,
    logger: (message) => {
      if (message.status !== 'recognizing text') return
      onProgress({ page, progress: (page + 1 + message.progress) / steps })
    },
  })
  const stop = () => void worker.terminate()
  signal.addEventListener('abort', stop)

  try {
    signal.throwIfAborted()
    onProgress({ page: 0, progress: 1 / steps })
    const results: OcrPage[] = []
    for (; page < pages.length; page++) {
      const { data } = await worker.recognize(pages[page]!)
      signal.throwIfAborted()
      results.push({ text: data.text.trim(), confidence: data.confidence })
    }
    return results
  } finally {
    signal.removeEventListener('abort', stop)
    await worker.terminate().catch(() => {})
  }
}
