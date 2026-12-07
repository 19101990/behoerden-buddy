// Prepares photos for text recognition, in the browser.
import { evenOutLighting, fromGrey, toGrey } from './lighting'

/** Long enough for small print on an A4 page, small enough to read quickly. */
const MAX_SIDE = 3000

/**
 * Draws the photo upright, as phones store their rotation separately, makes
 * very large photos smaller, and evens out shadows. This also drops the
 * photo's metadata.
 */
export async function preparePhoto(photo: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' })
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = new OffscreenCanvas(
      Math.round(bitmap.width * scale),
      Math.round(bitmap.height * scale),
    )
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No canvas')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    const even = evenOutLighting(toGrey(pixels.data), canvas.width, canvas.height)
    fromGrey(even, pixels.data)
    context.putImageData(pixels, 0, 0)
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    bitmap.close()
  }
}

/** Turns a page upside down, for scans that were fed the wrong way round. */
export async function turnUpsideDown(image: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(image)
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No canvas')
    context.translate(bitmap.width, bitmap.height)
    context.rotate(Math.PI)
    context.drawImage(bitmap, 0, 0)
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    bitmap.close()
  }
}
