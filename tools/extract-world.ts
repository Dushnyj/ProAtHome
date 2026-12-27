// Offline-only. The nine map tiles are examples for the map canvas, not
// writable theme materials. No font or map package is opened by the studio.
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'
import { openUtx } from 'utx-engine'
import { encode } from 'fast-png'

const file = 'L2Font.utx'
const bytes = await readFile('fixtures/local/Scryde/SysTextures/' + file)
if (createHash('sha256').update(bytes).digest('hex') !==
    'ee9a6d1e90652528e24c3b04406c235dcad63438507f276fbfd7fcfe35fa7de9') throw Error('Unexpected map source')
const pkg = openUtx(file, bytes)
// The first column holds Gracia; columns 2–3 are Aden. Ignore the black
// padding at the right and bottom. Stitch before downsampling to avoid seams.
function region(first: number, width: number) {
  const height = 2048 + 572
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y += 1024) for (let x = 0; x < width; x += 1024) {
    const n = first + (y / 1024) * 3 + x / 1024
    const tile = pkg.pixels('Minimap.worldmap' + n)
    if (tile.width !== 1024 || tile.height !== 1024) throw Error('Unexpected tile size')
    for (let row = 0; row < Math.min(1024, height - y); row++) {
      const i = row * 4096
      data.set(tile.rgba.subarray(i, i + Math.min(width - x, 1024) * 4), ((y + row) * width + x) * 4)
    }
  }
  return 'data:image/png;base64,' + Buffer.from(encode({ width, height, data, depth: 8, channels: 4 })).toString('base64')
}
const browser = await chromium.launch({ channel: process.env.PAH_BROWSER ?? 'msedge', headless: true })
try {
  const page = await browser.newPage({ offline: true })
  const bake = (src: string) => page.evaluate(async url => {
    const img = new Image()
    img.src = url
    await img.decode()
    const c = document.createElement('canvas')
    c.width = Math.round(img.width / 2)
    c.height = img.height / 2
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/webp', .9)
  }, src)
  const data = { aden: await bake(region(2, 1024 + 953)), gracia: await bake(region(1, 819)) }
  await writeFile('assets/theme/world.json', JSON.stringify(data) + '\n')
} finally { await browser.close() }
