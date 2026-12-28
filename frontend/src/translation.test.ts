import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findTranslation } from './translation.ts'

const PASSAGES = [
  { german: 'Finanzamt Musterstadt', english: 'Musterstadt tax office' },
  {
    german: 'Bitte zahlen Sie 462,00 EUR bis zum 16.10.2026.',
    english: 'Please pay EUR 462.00 by 16.10.2026.',
  },
  { german: 'Die Organisation übernimmt die Stadt.', english: 'The city does the organising.' },
  { german: 'Gem. Abs.', english: 'According to para.' },
  { german: '2 gilt dies.', english: '2 this applies.' },
]

test('a quote gets the translation of its sentence', () => {
  assert.equal(findTranslation('bis zum 16.10.2026', PASSAGES), 'Please pay EUR 462.00 by 16.10.2026.')
  assert.equal(findTranslation('Finanzamt Musterstadt', PASSAGES), 'Musterstadt tax office')
})

test('line breaks and split words in the quote do not matter', () => {
  assert.equal(
    findTranslation('Die Organisa-\ntion übernimmt', PASSAGES),
    'The city does the organising.',
  )
  assert.equal(findTranslation('zahlen  Sie\n462,00 EUR.', PASSAGES), 'Please pay EUR 462.00 by 16.10.2026.')
})

test('a quote across a sentence end gets both translations', () => {
  assert.equal(findTranslation('Gem. Abs. 2 gilt', PASSAGES), 'According to para. 2 this applies.')
})

test('a quote that is not in the letter has no translation', () => {
  assert.equal(findTranslation('bis zum 31.12.2099', PASSAGES), null)
  assert.equal(findTranslation('', PASSAGES), null)
})
