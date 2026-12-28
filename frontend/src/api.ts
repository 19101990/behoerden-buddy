import type { Analysis, TranslatedPassage } from './types'

/** An error whose message can be shown to the user. */
export class ApiError extends Error {}

const UNREACHABLE = 'The backend could not be reached. Is it running?'

interface Options {
  /** Hide the recipient's name and address, IBANs and tax numbers from the AI. */
  hidePersonalData: boolean
}

/** Sends a PDF file, or text pasted by the user, to be analysed. */
export function analyzeLetter(
  letter: File | string,
  signal: AbortSignal,
  options: Options,
): Promise<Analysis> {
  return send<Analysis>('analysis', letter, signal, options)
}

/**
 * Asks for the letter in English, at the same time as its analysis. Null if it
 * could not be translated: the analysis is shown either way.
 */
export async function translateLetter(
  letter: File | string,
  signal: AbortSignal,
  options: Options,
): Promise<TranslatedPassage[] | null> {
  try {
    const body = await send<{ translation: TranslatedPassage[] | null }>(
      'translation',
      letter,
      signal,
      options,
    )
    return body.translation
  } catch {
    return null
  }
}

async function send<T>(
  path: 'analysis' | 'translation',
  letter: File | string,
  signal: AbortSignal,
  { hidePersonalData }: Options,
): Promise<T> {
  const contentType = typeof letter === 'string' ? 'text/plain; charset=utf-8' : 'application/pdf'
  let response: Response
  try {
    const query = hidePersonalData ? '?hide_personal_data=true' : ''
    response = await fetch(`/api/letters/${path}${query}`, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: letter,
      signal,
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw new ApiError(UNREACHABLE)
  }

  let body: unknown
  try {
    body = await response.json()
  } catch (error) {
    if (signal.aborted) throw error
    // Errors from our backend are always JSON. Anything else is from the proxy.
    throw new ApiError(UNREACHABLE)
  }
  if (!response.ok) throw new ApiError(errorMessage(body))
  return body as T
}

function errorMessage(body: unknown): string {
  if (typeof body === 'object' && body !== null && 'detail' in body) {
    const { detail } = body
    if (typeof detail === 'object' && detail !== null && 'message' in detail) {
      if (typeof detail.message === 'string') return detail.message
    }
  }
  return 'Something went wrong. Please try again.'
}
