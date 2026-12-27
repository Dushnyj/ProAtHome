// Offline only. Render the original metalwork at 6x, then pack the fractional
// coverage of each pigment, not a flattened screenshot. Browser and Node use
// exactly the same masks when the user recolors the theme.
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { zlibSync } from 'fflate'

const inks = ['#151724', '#969AB9', '#AE83FB', '#E2E8FF', '#FFFFFF']
const art = await readFile('assets/theme/moon.svg', 'utf8')
const width = 208, height = 166
const browser = await chromium.launch({ channel: process.env.PAH_BROWSER ?? 'msedge', headless: true })
try {
  const page = await browser.newPage({ offline: true })
  const bytes = await page.evaluate(async ({ art, inks, width, height }) => {
    const scale = 6, pitch = width * scale
    const canvas = document.createElement('canvas')
    canvas.width = pitch
    canvas.height = height * scale
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const output = new Uint8Array(width * height * 6)
    for (const first of [0, 3]) {
      const channels = ['red', 'lime', 'blue']
      const svg = art.replace(/#[A-F0-9]{6}\b/g, hex => {
        if (hex === '#000000') return 'black'
        if (!inks.includes(hex)) throw Error('Unmapped pigment ' + hex)
        return channels[inks.indexOf(hex) - first] ?? 'black'
      })
      const img = new Image()
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
      await img.decode()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      for (let k = 0; k < width * height; k++) {
        const begin = (Math.floor(k / width) * pitch + k % width) * scale
        let a = 0, r = 0, g = 0, b = 0
        for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
          const i = 4 * (begin + y * pitch + x), alpha = data[i + 3]!
          a += alpha
          r += data[i]! * alpha
          g += data[i + 1]! * alpha
          b += data[i + 2]! * alpha
        }
        if (!a) continue
        const j = k * 6 + first
        output[j] = Math.round(r / a)
        output[j + 1] = Math.round(g / a)
        output[j + 2] = first ? Math.round(a / scale ** 2) : Math.round(b / a)
      }
    }
    // Chromium can dither even a perfectly flat gradient by one code
    // value. Reuse an identical texel across every expandable seam.
    const copy = (x: number, y: number, sx: number, sy: number) => {
      const start = (sy * width + sx) * 6
      output.copyWithin((y * width + x) * 6, start, start + 6)
    }
    for (let y = 0; y < 38; y++) {
      for (let x = 31; x <= 41; x++) {
        copy(x, y, 34, y)
        copy(width - 1 - x, y, 34, y)
      }
    }
    for (let x = 0; x < width; x++) {
      for (let y = 65; y < 136; y++) copy(x, y, x, 96)
    }
    for (let y = 38; y < height; y++) {
      for (let x = 32; x < width - 32; x++) copy(x, y, 72, y)
    }
    return Array.from(output)
  }, { art, inks, width, height })
  const data = Buffer.from(zlibSync(Uint8Array.from(bytes), { level: 9 })).toString('base64')
  await writeFile('assets/theme/moon.json', JSON.stringify({ width, height, data }) + '\n')
  console.log('Moon relief:', bytes.length, 'bytes;', data.length, 'base64 characters')
} finally { await browser.close() }
