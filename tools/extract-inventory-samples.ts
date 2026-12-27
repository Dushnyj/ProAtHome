// Rebuild the static contents of the stage-five character and skill windows.
// No screenshot, window pixels, UTX tracks or controls are loaded by the UI.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { decode } from 'fast-png'
import { zlibSync } from 'fflate'
import { openUtx } from 'utx-engine'
import { gear, skillGroups, slotStep } from './studio/window-geometry.ts'

const path = process.argv[2]
if (!path) throw Error('Usage: node tools/extract-inventory-samples.ts <stock screenshot 2>')
const bytes = readFileSync(path)
if (createHash('sha256').update(bytes).digest('hex') !== 'd4b1fcf37edfb6c77c9110819dbd9463208089a9dd31c971becc21bcca2def7c') {
  throw Error('Expected the original 1919 × 1032 Scryde capture with Inventory and Skills open')
}
const ref = decode(bytes)
const icons = openUtx('Icon.utx', readFileSync('fixtures/local/Scryde/SysTextures/Icon.utx'))
type Spot = readonly [number, number]
function sheet(w: number, h: number, sources: readonly (Spot | number)[]) {
  const width = w * sources.length
  const pixels = new Uint8Array(width * h * 4)
  for (const [i, source] of sources.entries()) {
    const data = typeof source === 'number' ? icons.pixels('skill_i.skill' + String(source).padStart(4, '0')) : null
    if (data && (data.width !== w || data.height !== h)) throw Error('Unexpected skill size')
    const [x, y] = typeof source === 'number' ? [0, 0] : source
    for (let row = 0; row < h; row++) {
      const first = 4 * (x + (y + row) * (data?.width ?? ref.width))
      pixels.set((data?.rgba ?? ref.data).subarray(first, first + w * 4), 4 * (row * width + i * w))
    }
  }
  return pack(width, h, pixels)
}
function pack(width: number, height: number, raw: Uint8Array) {
  return { width, height, pixels: Buffer.from(zlibSync(raw, { level: 9 })).toString('base64') }
}
function grid(left: number, top: number, count: number, cols: number): Spot[] {
  return Array.from({ length: count }, (_, i) => [left + slotStep * (i % cols), top + slotStep * Math.floor(i / cols)])
}

// CharacterViewportWindow @509578 overlays the pedestal. Register only its
// visible silhouette; even the negative space between the legs is transparent.
// Contours use quarter-texel coordinates relative to (1384,568). Source
// pixels keep their RGB values; no part of the window is used as a backdrop.
const silhouette: readonly Spot[] = [
  [160,37],[180,37],[208,48],[223,64],[232,64],[253,44],[284,30],[292,39],[296,62],[290,87],
  [271,90],[250,81],[264,98],[265,125],[308,112],[264,144],[260,161],[248,177],[262,185],[297,201],
  [296,194],[307,212],[326,177],[324,207],[350,166],[337,213],[344,229],[368,211],[354,239],[367,292],
  [340,267],[329,274],[357,362],[376,384],[400,438],[405,494],[389,537],[374,563],[385,756],[377,790],
  [372,772],[355,836],[353,915],[342,904],[340,854],[328,808],[328,859],[319,867],[313,812],[310,884],
  [304,883],[295,845],[284,872],[276,868],[281,894],[297,933],[284,948],[264,948],[253,941],[248,908],
  [237,946],[226,959],[197,969],[178,966],[177,955],[198,920],[210,875],[207,815],[180,674],[171,642],
  [146,503],[130,505],[115,517],[110,511],[91,531],[77,551],[122,579],[91,568],[75,597],[78,567],[28,601],
  [28,573],[55,538],[33,522],[58,516],[47,487],[69,512],[109,493],[107,477],[83,459],[80,447],[142,379],
  [159,356],[167,288],[151,263],[163,241],[192,211],[212,193],[212,172],[199,160],[197,151],[148,116],
  [196,134],[197,93],[205,78],[183,96],[166,91],[159,72],
]
const gap: readonly Spot[] = [[216,592],[216,633],[227,667],[220,604]]
function figure() {
  const width = 110, height = 246
  const out = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    const v = 4 * y + 2, crossings: number[] = []
    for (const loop of [silhouette, gap]) {
      let [ax, ay] = loop.at(-1)!
      for (const [bx, by] of loop) {
        if ((ay > v) !== (by > v)) crossings.push(ax + (bx - ax) * (v - ay) / (by - ay))
        ax = bx
        ay = by
      }
    }
    crossings.sort((a, b) => a - b)
    for (let i = 0; i < crossings.length; i += 2) {
      const start = Math.ceil((crossings[i]! - 2) / 4), end = Math.ceil((crossings[i + 1]! - 2) / 4)
      const src = 4 * ((568 + y) * ref.width + 1384 + start)
      out.set(ref.data.subarray(src, src + (end - start) * 4), 4 * (y * width + start))
    }
  }
  return pack(width, height, out)
}

const active = [
  ...grid(35, 265, 1, 6), ...grid(35, 337, 21, 6), ...grid(35, 517, 15, 6),
  1056, 1064, 1069, 1071, 1092, 1160, 1164, 1167, 1201, 1206, 1223, 1263, 1358,
  221, 256, 288, 312, 336, 337,
  1323, 1324, 1325, 1326, 1327, 1374, 1375, 1376,
]
if (active.length !== skillGroups.reduce((total, g) => total + g.count, 0)) throw Error('Skill sample count changed')
const contents = {
  player: figure(),
  gear: sheet(32, 32, gear.map(([x, y]): Spot => [1351 + x, 501 + y])),
  bag: sheet(32, 32, grid(1561, 559, 20, 9)),
  skills: sheet(32, 32, active),
  passives: sheet(32, 32, [141, 142, 144, 153, 191, 211, 213, 227, 231, 234, 236, 244, 249, 330, 925]),
}
mkdirSync('assets/theme/wardrobe', { recursive: true })
writeFileSync('assets/theme/wardrobe/samples.json', JSON.stringify(contents) + '\n')
