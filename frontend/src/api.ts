import type { Analysis } from './types'

/** An error whose message can be shown to the user. */
export class ApiError extends Error {}

const UNREACHABLE = 'The backend could not be reached. Is it running?'

export async function analyzeLetter(file: File, signal: AbortSignal): Promise<Analysis> {
  let response: Response
  try {
    response = await fetch('/api/letters/analysis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf' },
      body: file,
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
  return body as Analysis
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
