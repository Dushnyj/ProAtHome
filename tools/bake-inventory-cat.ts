// Compile the original nap painting into a standalone, native-scale RGBA stamp.
// No screenshot, interface chrome or modified UTX is needed at runtime.
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { decode } from 'fast-png'
import { zlibSync } from 'fflate'
import { resize } from 'utx-engine/transfer'

const path = process.argv[2]
if (!path) throw Error('Usage: node tools/bake-inventory-cat.ts <path to art/sleeping.png>')
const file = await readFile(path)
if (createHash('sha256').update(file).digest('hex') !==
    'aef5924c80c59be24f2b63599a7e160fb7fb5f72aa06b7abb35a55a5cbce50a8') throw Error('Unexpected artwork')
const image = decode(file)
if (image.depth !== 8 || image.channels !== 4) throw Error('Expected RGBA8')
// Ignore stray low-alpha pixels in the transparent margins. This is the
// original Insignia artwork's silhouette threshold, not a cutout mask.
let l = image.width, t = image.height, r = -1, b = -1
for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
  if (image.data[(y * image.width + x) * 4 + 3]! <= 22) continue
  l = Math.min(l, x); t = Math.min(t, y)
  r = Math.max(r, x); b = Math.max(b, y)
}
const w = r - l + 1, h = b - t + 1
const rgba = new Uint8Array(w * h * 4)
for (let y = 0; y < h; y++) {
  const offset = ((t + y) * image.width + l) * 4
  rgba.set(image.data.subarray(offset, offset + w * 4), y * w * 4)
}
const width = 64, height = Math.round(width * h / w)
const result = resize({ width: w, height: h, rgba }, width, height, 'fit', true)
if (!('rgba' in result) || height > 38) throw Error('Stamp exceeds the floor clearance')
const data = Buffer.from(zlibSync(result.rgba, { level: 9 })).toString('base64')
const stamp = { left: 71, top: 244, width, height, data }
await writeFile('assets/theme/inventory-cat.json', JSON.stringify(stamp) + '\n')
console.log('Inventory: ' + width + 'x' + height + ', (' + stamp.left + ',' + stamp.top + ')')
