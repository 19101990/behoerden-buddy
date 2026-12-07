// Evens out the lighting of a photographed page before text recognition.
// Tesseract turns the image into black and white with one threshold for the
// whole page, so text in a shadow is lost. Dividing each pixel by the
// brightness of the paper around it makes the paper white everywhere.

/** About 40 areas along the long side: larger than a letter, smaller than a shadow. */
const AREAS = 40

/** Grey values from RGBA pixels, as the eye sees brightness. */
export function toGrey(rgba: Uint8ClampedArray): Uint8ClampedArray {
  const grey = new Uint8ClampedArray(rgba.length / 4)
  for (let i = 0; i < grey.length; i++) {
    grey[i] = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!
  }
  return grey
}

/** Writes grey values back into RGBA pixels. */
export function fromGrey(grey: Uint8ClampedArray, rgba: Uint8ClampedArray): void {
  for (let i = 0; i < grey.length; i++) {
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = grey[i]!
    rgba[i * 4 + 3] = 255
  }
}

export function evenOutLighting(grey: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const size = Math.max(8, Math.round(Math.max(width, height) / AREAS))
  const columns = Math.ceil(width / size)
  const rows = Math.ceil(height / size)

  // The brightest pixel of each area is taken to be paper.
  const paper = new Float32Array(columns * rows)
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / size) * columns
    for (let x = 0; x < width; x++) {
      const area = row + Math.floor(x / size)
      const value = grey[y * width + x]!
      if (value > paper[area]!) paper[area] = value
    }
  }

  // An area full of text, such as a bold heading, may have no paper, so take
  // the brightest neighbour, then soften the steps between areas.
  const spread = neighbours(paper, columns, rows, Math.max)
  const smooth = neighbours(spread, columns, rows, (...values) => {
    return values.reduce((sum, value) => sum + value, 0) / values.length
  })

  // Divide by the paper brightness, read between the area centres.
  const result = new Uint8ClampedArray(grey.length)
  for (let y = 0; y < height; y++) {
    const fy = Math.min(Math.max((y + 0.5) / size - 0.5, 0), rows - 1)
    const y0 = Math.floor(fy)
    const y1 = Math.min(y0 + 1, rows - 1)
    const ty = fy - y0
    for (let x = 0; x < width; x++) {
      const fx = Math.min(Math.max((x + 0.5) / size - 0.5, 0), columns - 1)
      const x0 = Math.floor(fx)
      const x1 = Math.min(x0 + 1, columns - 1)
      const tx = fx - x0
      const top = smooth[y0 * columns + x0]! * (1 - tx) + smooth[y0 * columns + x1]! * tx
      const bottom = smooth[y1 * columns + x0]! * (1 - tx) + smooth[y1 * columns + x1]! * tx
      const background = Math.max(top * (1 - ty) + bottom * ty, 1)
      result[y * width + x] = (grey[y * width + x]! * 255) / background
    }
  }
  return result
}

/** Combines each area with its eight neighbours. */
function neighbours(
  values: Float32Array,
  columns: number,
  rows: number,
  combine: (...values: number[]) => number,
): Float32Array {
  const result = new Float32Array(values.length)
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const around: number[] = []
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const r = row + dy
          const c = column + dx
          if (r >= 0 && r < rows && c >= 0 && c < columns) around.push(values[r * columns + c]!)
        }
      }
      result[row * columns + column] = combine(...around)
    }
  }
  return result
}
