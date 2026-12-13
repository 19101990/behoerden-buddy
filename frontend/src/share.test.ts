import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sortShared } from './share.ts'

const pdf = { name: 'letter.pdf', type: 'application/pdf' }
const photo = { name: 'page-1.jpg', type: 'image/jpeg' }

test('nothing shared', () => {
  assert.equal(sortShared([]), null)
})

test('one PDF', () => {
  assert.deepEqual(sortShared([pdf]), { kind: 'pdf', file: pdf })
})

test('a PDF without a type is recognised by its name', () => {
  const untyped = { name: 'Bescheid.PDF', type: '' }
  assert.deepEqual(sortShared([untyped]), { kind: 'pdf', file: untyped })
})

test('photos, in the order they were shared', () => {
  const second = { name: 'page-2.png', type: 'image/png' }
  assert.deepEqual(sortShared([photo, second]), { kind: 'photos', files: [photo, second] })
})

test('other files are left to the photo check, which explains the problem', () => {
  const text = { name: 'notes.txt', type: 'text/plain' }
  assert.deepEqual(sortShared([text]), { kind: 'photos', files: [text] })
})

test('a PDF together with other files is refused', () => {
  assert.equal(sortShared([pdf, photo])?.kind, 'problem')
  assert.equal(sortShared([pdf, pdf])?.kind, 'problem')
})
