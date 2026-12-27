// Offline conversion of the original Moon Cat artwork, not a crop of a HUD
// or a previously modified UTX. The published editor needs only this stamp.
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { decode } from 'fast-png'
import { zlibSync } from 'fflate'
import { resize } from 'utx-engine/transfer'

const path = process.argv[2]
if (!path) throw Error('Usage: node tools/bake-radar-cat.ts <path to art/kitten.png>')
const file = await readFile(path)
if (createHash('sha256').update(file).digest('hex') !==
    'c046521db392f35664fad7ee53f975a920ca113546182e53ea3f548956d07f4d') throw Error('Unexpected cat artwork')
const image = decode(file)
if (image.depth !== 8 || image.channels !== 4) throw Error('Expected RGBA8')
const w = 67, h = Math.round(image.height * w / image.width)
const cat = resize({ width: image.width, height: image.height, rgba: new Uint8Array(image.data) },
  w, h, 'fit', true)
if (!('rgba' in cat)) throw Error('Unexpected indexed result')

// Place the original 67×48 sprite at (-1,132) and bake its contact
// shadow into the available padding. Never darken the compass or map.
const left = 0, top = 130, width = 67, height = 50
const rgba = new Uint8Array(width * height * 4)
const alpha = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h ? cat.rgba[4 * (y * w + x) + 3]! / 255 : 0
for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
  const u = x + 1, v = y - 2
  const i = (v * w + u) * 4, j = (y * width + x) * 4
  const a = alpha(u, v)
  const distance = Math.hypot(x + left - 89.5, y + top - 89.5)
  if (distance < 78) {
    if (a) throw Error('Cat would obscure compass at ' + x + ':' + y)
    continue
  }
  let shadow = 0
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    shadow += alpha(u + dx, v + dy - 1) * (3 - Math.abs(dx)) * (3 - Math.abs(dy)) / 81
  }
  const shade = .8 * shadow * (1 - a)
  const fill = a + shade
  if (fill < .002) continue
  for (let c = 0; c < 3; c++) {
    const color = a ? cat.rgba[i + c]! : 0
    rgba[j + c] = Math.round((color * a + [6, 4, 17][c]! * shade) / fill)
  }
  rgba[j + 3] = Math.round(255 * fill)
}
const data = Buffer.from(zlibSync(rgba, { level: 9 })).toString('base64')
await writeFile('assets/theme/radar-cat.json', JSON.stringify({ width, height, left, top, data }) + '\n')
console.log('Radar cat:', width, '×', height, 'at', left, top, '·', data.length, 'base64 characters')
