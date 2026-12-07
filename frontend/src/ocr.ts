// Text recognition in the browser. Photos never leave the device.
import { createWorker, OEM } from 'tesseract.js'
import { turnUpsideDown } from './images'

// Served by local-files.ts. Without these paths, Tesseract.js loads its files from a CDN.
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
  /** The page read better turned round, so it was probably upside down. */
  upsideDown: boolean
}

/** Below this, the page is read again turned round, which takes as long again. */
const RETRY_BELOW = 60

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
      const read = async (image: Blob) => {
        const { data } = await worker.recognize(image)
        signal.throwIfAborted()
        return { text: data.text.trim(), confidence: data.confidence }
      }
      const image = pages[page]!
      let result: OcrPage = { ...(await read(image)), upsideDown: false }
      if (result.confidence < RETRY_BELOW) {
        // Tesseract cannot find the orientation itself without its larger engine.
        const turned = await read(await turnUpsideDown(image))
        if (turned.confidence > result.confidence) result = { ...turned, upsideDown: true }
      }
      results.push(result)
    }
    return results
  } finally {
    signal.removeEventListener('abort', stop)
    await worker.terminate().catch(() => {})
  }
}
