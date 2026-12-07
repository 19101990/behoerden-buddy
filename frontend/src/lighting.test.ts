import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evenOutLighting, fromGrey, toGrey } from './lighting.ts'

/** A page whose paper darkens from 250 on the left to 100 on the right, with text dots. */
function shadowedPage(width: number, height: number) {
  const grey = new Uint8ClampedArray(width * height)
  const text = new Set<number>()
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const paper = 250 - (150 * x) / (width - 1)
      const isText = x % 20 < 3 && y % 20 < 3
      if (isText) text.add(y * width + x)
      grey[y * width + x] = isText ? paper * 0.2 : paper
    }
  }
  return { grey, text }
}

test('shadowed paper becomes white, and the text stays dark', () => {
  const width = 400
  const height = 300
  const { grey, text } = shadowedPage(width, height)

  const result = evenOutLighting(grey, width, height)

  let darkestPaper = 255
  let lightestText = 0
  for (let i = 0; i < result.length; i++) {
    if (text.has(i)) lightestText = Math.max(lightestText, result[i]!)
    else darkestPaper = Math.min(darkestPaper, result[i]!)
  }
  // Before, text on the bright side (50) was lighter than paper in the shadow (100).
  assert.ok(darkestPaper >= 225, `paper ${darkestPaper}`)
  assert.ok(lightestText <= 75, `text ${lightestText}`)
})

test('an even page is left almost as it is', () => {
  const grey = new Uint8ClampedArray(200 * 100).fill(255)
  grey[5050] = 30

  const result = evenOutLighting(grey, 200, 100)

  assert.equal(result[0], 255)
  assert.equal(result[5050], 30)
})

test('colour pixels become grey and back', () => {
  const rgba = new Uint8ClampedArray([255, 0, 0, 255, 10, 20, 30, 128])
  const grey = toGrey(rgba)
  assert.deepEqual([...grey], [76, 18])

  fromGrey(grey, rgba)
  assert.deepEqual([...rgba], [76, 76, 76, 255, 18, 18, 18, 255])
})
