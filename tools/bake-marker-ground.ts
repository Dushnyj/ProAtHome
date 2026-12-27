// Perspective sample of the actual Aden paving. No installed game paths.
// Render once, so preview playback needs just a single backdrop blit.
import { readFile, writeFile } from 'node:fs/promises'
import { openUtx } from 'utx-engine'
import { chromium } from 'playwright'
const name = 'Aden_Village_T.utx'
const utx = openUtx(name, await readFile('fixtures/local/Scryde/Textures/' + name))
const tile = utx.pixels('Aden_floor001')
const width = 1400, height = 680
const result = Buffer.alloc(width * height * 4)
function pixel(u: number, v: number, c: number) {
  const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y
  const get = (x: number, y: number) => tile.rgba[((y & 511) * 512 + (x & 511)) * 4 + c]!
  return (get(x,y) * (1 - fx) + get(x+1,y) * fx) * (1 - fy) +
    (get(x,y+1) * (1 - fx) + get(x+1,y+1) * fx) * fy
}
if (tile.width !== 512 || tile.height !== 512) throw Error('Unexpected Aden tile size')
for (let row = 0, index = 0; row < height; row++) for (let col = 0; col < width; col++, index += 4) {
  const x = (col - width / 2) / width, y = (row - height / 2) / height
  const scale = 520 / (1 + y * .50)
  const u = 256 + (x - .22 * y) * scale, v = 235 + (.83 * y + .24 * x) * scale
  const light = .81 - .39 * (x * x + y * y) + .08 * Math.cos(9*x + 5*y)
  const luma = pixel(u, v, 1)
  for (let c = 0; c < 3; c++) {
    // Dim, evening ambient light. Preserve the material's stone and moss.
    const texture = .7 * pixel(u, v, c) + .3 * luma
    result[index + c] = Math.max(0, Math.min(255, Math.round(texture * light * (.71 + .145 * c))))
  }
  result[index + 3] = 255
}
const browser = await chromium.launch({ channel: process.env.PAH_BROWSER ?? 'msedge' })
try {
  const page = await browser.newPage({ offline: true })
  const data = await page.evaluate(({ width, height, rgba }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    const pixels = Uint8ClampedArray.from(atob(rgba), c => c.charCodeAt(0))
    canvas.getContext('2d')!.putImageData(new ImageData(pixels, width, height), 0, 0)
    return canvas.toDataURL('image/webp', .94).split(',')[1]!
  }, { width, height, rgba: result.toString('base64') })
  await writeFile('assets/marker/floor.webp', Buffer.from(data, 'base64'))
} finally { await browser.close() }
