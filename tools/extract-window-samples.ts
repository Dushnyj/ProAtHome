// Optional, offline rebuild. The input is the unmodified interface-reference.png,
// not a previous skin. Only the interiors of item/action icons are sampled.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { decode } from 'fast-png'
import { zlibSync } from 'fflate'
import { openUtx } from 'utx-engine'

const original = process.argv[2]
if (!original) throw Error('Usage: node tools/extract-window-samples.ts <interface-reference.png>')
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const bytes = readFileSync(original)
if (hash(bytes) !== '7e0160a6698a2d3cf4c545f433a0326a28b03046e35e2eb4c04f93e60bd2a384') throw Error('Unexpected image')
const reference = decode(bytes)
const icon = openUtx('Icon.utx', readFileSync('fixtures/local/Scryde/SysTextures/Icon.utx'))
const out: Record<string, {width: number; height: number; pixels: string}> = {}
const root = 'exports/window-themes/stock/'
type Entry = { package: string; path: string; png: string; pngSHA256: string }
const { entries }: { entries: Entry[] } = JSON.parse(readFileSync(root + 'manifest.json', 'utf8'))
const stock = new Map(entries.map(t => [(t.package.slice(0, -4) + '.' + t.path).toLowerCase(), t]))
type Spot = readonly [number, number]
function sheet(name: string, w: number, h: number, parts: readonly (string | Spot | number)[]) {
  const width = w * parts.length
  const buffer = new Uint8Array(width * h * 4)
  for (const [i, part] of parts.entries()) {
    let source = reference, x = 0, y = 0
    if (typeof part === 'number') {
      const { rgba, width, height } = icon.pixels('skill_i.skill' + part)
      source = { ...reference, data: rgba, width, height }
    } else if (typeof part === 'string') {
      const row = stock.get(part.toLowerCase())
      if (!row) throw Error(part)
      const png = readFileSync(root + row.png)
      if (hash(png) !== row.pngSHA256) throw Error(part)
      source = decode(png)
    } else [x, y] = part
    if (source.channels !== 4 || source.depth !== 8 || x + w > source.width || y + h > source.height) throw Error(name)
    for (let row = 0; row < h; row++) {
      const offset = 4 * (x + (row + y) * source.width)
      buffer.set(source.data.subarray(offset, offset + w * 4), 4 * (row * width + i * w))
    }
  }
  out[name] = {width, height: h, pixels: Buffer.from(zlibSync(buffer, {level: 9})).toString('base64')}
}
function grid(x: number, y: number, count: number, cols: number): Spot[] {
  return Array.from({ length: count }, (_, i) => [x + 36 * (i % cols), y + 36 * Math.floor(i / cols)])
}
sheet('actions', 32, 32, [...grid(631, 97, 18, 8), ...grid(631, 264, 7, 8), ...grid(631, 359, 16, 8), ...grid(631, 454, 17, 8)])
// The last two cells in column six and the fourth row are partially
// obscured. Use their actual Icon.utx assets, not the obstructing UI.
sheet('skills', 32, 32, [[962, 140], ...grid(962, 212, 22, 6), ...grid(962, 392, 11, 6), 1240,
  ...grid(962, 464, 5, 6), 1392, 1460, 1500, 1502, 1507, 1218, 1532])
sheet('bag', 32, 32, grid(1383, 495, 32, 9))
// Parallel with equipped items in window-geometry.ts. Skip empty gear cells.
sheet('gear', 32, 32, [
  ...[36, 75, 114, 153, 192, 232, 272, 351].map((y): Spot => [1181, 437 + y]),
  ...[36, 114, 153, 193, 233, 272, 311, 351].map((y): Spot => [1335, 437 + y]), [1219, 473],
])
sheet('henna', 16, 16, [[1219, 512], [1219, 532], [1219, 552]])
// Only semantic glyphs belong here. Window decoration and control states
// are resolved via the same material provider as the UTX writer.
sheet('currency', 18, 13, ['Adena', 'Weight'].map(k => 'L2UI_CT1.Icon.Icon_DF_Common_' + k))
sheet('role', 16, 16, ['patch.UnionWnd.PlayerClass_Icon'])
writeFileSync('assets/theme/window-samples.json', JSON.stringify(out) + '\n')
