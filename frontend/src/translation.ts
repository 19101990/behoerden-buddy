// Finds the English translation of a quote. The letter is translated passage by
// passage, and a quote is at most one sentence, so it is the translation of the
// passage, or the few passages, that contain the quote.

import type { TranslatedPassage } from './types'

/** Passages joined to find a quote that spans a sentence end. */
const MOST_PASSAGES = 3

/** The same text with words split at a line end joined, and spaces evened out. */
function normalize(text: string): string {
  return text
    .replace(/(?<=\p{Ll})-\s+(?=\p{Ll})/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function findTranslation(quote: string, passages: TranslatedPassage[]): string | null {
  // A quote may end with its own full stop in the middle of a sentence.
  const wanted = normalize(quote).replace(/[ .,;:]+$/, '')
  if (!wanted) return null
  const german = passages.map((passage) => normalize(passage.german))
  for (let count = 1; count <= MOST_PASSAGES; count++) {
    for (let start = 0; start + count <= passages.length; start++) {
      if (german.slice(start, start + count).join(' ').includes(wanted)) {
        return passages
          .slice(start, start + count)
          .map((passage) => passage.english)
          .join(' ')
      }
    }
  }
  return null
}
