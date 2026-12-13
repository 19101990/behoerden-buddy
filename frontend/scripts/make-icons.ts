// Draws the app icons for installing the app, from the same shapes as
// public/favicon.svg. Run after changing the logo: npm run make:icons

import { writeFileSync } from 'node:fs'
import { createCanvas, loadImage } from '@napi-rs/canvas'

const GREEN = '#0b6655'
const OUT = new URL('../public/icons/', import.meta.url)

// The letter and tick of the favicon, in its 32 × 32 grid.
const GLYPH = `
  <path d="M8 12.2c0-1.2 1-2.2 2.2-2.2h11.6c1.2 0 2.2 1 2.2 2.2v8.6c0 1.2-1 2.2-2.2 2.2H10.2A2.2 2.2 0 0 1 8 20.8v-8.6Z" fill="none" stroke="#fff" stroke-width="2" />
  <path d="m12 16 3 2.8 5.2-5.3" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />`

/**
 * rounded: the favicon's rounded square, for places that show the icon as it is.
 * Otherwise the square is filled to the edges, for systems that cut their own
 * shape (Android's maskable icons, iOS), and the glyph is scaled by `scale`.
 */
function svg(rounded: boolean, scale = 1): string {
  const offset = 16 - 16 * scale
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="${rounded ? 9 : 0}" fill="${GREEN}" />
  <g transform="translate(${offset} ${offset}) scale(${scale})">${GLYPH}</g>
</svg>`
}

async function draw(name: string, size: number, source: string) {
  const image = await loadImage(Buffer.from(source))
  const canvas = createCanvas(size, size)
  canvas.getContext('2d').drawImage(image, 0, 0, size, size)
  writeFileSync(new URL(name, OUT), canvas.toBuffer('image/png'))
}

await draw('icon-192.png', 192, svg(true))
await draw('icon-512.png', 512, svg(true))
// Android may cut maskable icons to a circle of 80 % of the width. The glyph's
// corners, scaled by 1.2, stay just inside it.
await draw('maskable-512.png', 512, svg(false, 1.2))
await draw('apple-touch-icon.png', 180, svg(false, 1.2))
