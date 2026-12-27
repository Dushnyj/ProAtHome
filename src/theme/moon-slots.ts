import { unzlibSync } from 'fflate'
import nap from '../../assets/theme/inventory-cat.json' with { type: 'json' }
import type { Material } from './materials.ts'
import { accent, decor, panel, slot, trim } from './artwork.ts'
import { cover, shader } from './moon-paint.ts'

const { abs, max, min, hypot, round } = Math
const positions: Readonly<Record<string, number>> = {
  'ItemWindow.ItemWindow_DF_SlotBox': 37,
  'ItemWindow.ItemWindow_DF_Slotbox_2x2': 36,
  'ItemWindow.ItemWindow_DF_SlotBox_3x2': 37,
  'ItemWindow.ItemWindow_DF_SlotBox_4x2': 38,
  'ItemWindow.SlotBox_Default': 34,
}

// The shortcut uses the 34² interior of a single well. Inventory sheets
// include the extra left gutter and two scanlines below each icon. Shade
// one cell, then stamp only inside the coverage of the original sheet.
function wells(m: Material, pitch: number, out: Uint8Array, ramps: Uint8Array, source: Uint8Array, opacity: number) {
  const single = pitch === 34
  const side = 36
  const cell = new Uint8Array(side * side * 4)
  const tint = shader(cell, ramps)
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const i = (side * y + x) * 4
    const u = x - (single ? 0 : 1)
    const dx = min(u, 33 - u), dy = min(y, 33 - y)
    const depth = min(dx, dy)
    const corner = dx + dy
    const back = y === 33 || u === 33
    if (depth < 0) {
      tint(i, panel, 51)
      cell[i + 3] = round(86 * opacity / 100)
    } else if (depth === 0) {
      // The well is cut into the surface, so its lit edge is at the bottom.
      const light = (back ? 65 : 33) + (single ? 16 : 0)
      tint(i, trim, light + max(0, 5 - corner) * 5)
      cell[i + 3] = round((corner ? 216 : 115) * opacity / 100)
    } else {
      const ambient = 128 - max(0, 7 - depth) ** 2 * 1.7
      tint(i, slot, ambient)
      tint(i, accent, 95, max(0, .058 * (1 - hypot(u - 17, y - 25) / 18)))
      if (corner <= 4) tint(i, trim, 65, .48)
      cell[i + 3] = round((single ? 197 : 159) * opacity / 100)
    }
  }
  for (let y = 0; y < m.height; y++) {
    const row = y % side
    for (let x = 0; x < m.width; x++) {
      const col = single ? x : x % pitch
      const i = 4 * (y * m.width + x)
      if (!source[i + 3] || col >= side) continue
      const j = 4 * (row * side + col)
      out[i] = cell[j]!
      out[i + 1] = cell[j + 1]!
      out[i + 2] = cell[j + 2]!
      out[i + 3] = cell[j + 3]!
    }
  }
}

function iconEdge(m: Material, out: Uint8Array, ramps: Uint8Array, source: Uint8Array) {
  const tint = shader(out, ramps)
  const over = m.path.endsWith('_Over'), pressed = m.path.endsWith('_Down')
  for (let y = 0; y < 34; y++) for (let x = 0; x < 34; x++) {
    const i = 4 * (y * m.width + x)
    if (!source[i + 3]) continue
    const dx = min(x, 33 - x), dy = min(y, 33 - y)
    const d = min(dx, dy)
    const upper = (dy <= dx ? y : x) < 17
    if (d === 0) {
      const shine = max(0, 5 - dx - dy)
      tint(i, over ? accent : trim, (pressed ? 49 : over ? 157 : upper ? 99 : 52) + shine * 10)
      if (shine === 5 && !pressed) tint(i, decor, 125)
    } else if (over) tint(i, accent, 139)
    else tint(i, panel, pressed ? 43 : 102)
  }
}

let sleeping: Uint8Array | undefined

// Pigment only: the kitten lives on the equipment floor, not on the
// character or the slot layer. Retain the client's alpha, including holes.
function placeKitten(out: Uint8Array, stride: number) {
  sleeping ??= unzlibSync(Uint8Array.from(atob(nap.data), c => c.charCodeAt(0)))
  for (let y = 0; y < nap.height; y++) for (let x = 0; x < nap.width; x++) {
    const src = (y * nap.width + x) * 4
    const dst = ((y + nap.top) * stride + x + nap.left) * 4
    const a = sleeping[src + 3]! / 255
    if (!a || !out[dst + 3]) continue
    // The full-size coat is near-black. Lift only the midtones to keep
    // the eyelids and whiskers legible after downsampling to 64 texels.
    for (let c = 0; c < 3; c++) {
      const v = sleeping[src + c]!
      const fur = v + 0.48 * v * (1 - v / 255)
      out[dst + c] = round(out[dst + c]! * (1 - a) + fur * a)
    }
  }
}

// The character model stands on this oval. Keep the actual character and
// equipment silhouettes clear: the floor engraving ends at y=297.
function dais(m: Material, out: Uint8Array, ramps: Uint8Array, source: Uint8Array, opacity: number) {
  const tint = shader(out, ramps)
  for (let y = 0; y < 365; y++) for (let x = 0; x < 211; x++) {
    const i = (y * m.width + x) * 4
    if (!source[i + 3]) continue
    const u = x - 102, v = (y - 269) * 2.67
    const r = hypot(u, v)
    const side = max(0, 1 - abs(u) / 82)
    const halo = max(0, 1 - hypot(u / 88, (y - 223) / 128))
    tint(i, panel, 89 + side * 35)
    tint(i, accent, 102, halo * .34)
    // The top of the recess catches a pair of concave reflections. A
    // dim secondary arc behind the model echoes the astrolabe on the map.
    const d = hypot(u, y - 134)
    const glint = max(0, 1 - abs(u + 32) / 31)
    tint(i, trim, 93, cover(abs(d - 81) - .55) * (.2 + glint * .46) * side)
    tint(i, trim, 108, cover(abs(d - 77) - .52) * .27 * side)
    const arc = y - 37 + (u * u) / 324
    tint(i, trim, 87, max(0, 1 - abs(arc) / 11) * .37 * side)
    tint(i, decor, 130, cover(abs(arc) - .44) * side * .43)
    if (r < 94) {
      tint(i, accent, 127, .22 * max(0, 1 - abs(r - 70) / 24))
      tint(i, slot, 114, cover(r - 73) * .85)
      tint(i, trim, 98 - v * .31, cover(abs(r - 74) - 1.2))
      tint(i, accent, 131, cover(abs(r - 69) - .95))
      const compass = Math.atan2(u, v) * 8 / Math.PI
      const phase = abs(compass - round(compass))
      tint(i, decor, 139, cover(abs(r - 63) - 2.6) * max(0, 1 - phase * 11))
      // Measure distances in screen pixels rather than compressed ellipse
      // units so angled engravings have the same coverage on both axes.
      const orbit = max(1, hypot(u, v * 2.67) / max(r, 1))
      const inner = (r - 56) / orbit
      tint(i, trim, 83, cover(abs(inner) - .52))
      const rays = max(0, 1 - phase * 1.9)
      tint(i, accent, 115, .45 * rays * max(0, 1 - abs(r - 47) / 12))
      // Contact shadow directly under the paws. The engraving remains
      // visible around the silhouette without shining through the face.
      const shade = max(0, 1 - hypot((u - 1) / 37, (y - 278) / 6))
      tint(i, panel, 18, shade * .85)
      const arms = abs(u) - 46
      tint(i, accent, 152, cover(abs(arms) * .86 + abs(v) * .42 - 4.3))
    }
    // A soft key light separates the dark ears from the velvet recess.
    const light = max(0, 1 - hypot((x - 102) / 47, (y - 258) / 29))
    tint(i, accent, 144, light * light * .85)
    if (x >= 136 && x <= 151 && y >= 233 && y <= 253) {
      const spark = (dx: number, dy: number) => abs(dx) + abs(dy) * .78 + abs(dx * dy) * 2.2
      tint(i, accent, 160, cover(spark(x - 140, y - 246) - 2.7))
      tint(i, decor, 154, cover(spark(x - 146, y - 240) - 1.65))
    }
    out[i + 3] = round(source[i + 3]! * opacity / 100)
  }
  placeKitten(out, m.width)
}

export function moonSlots(m: Material, out: Uint8Array, ramps: Uint8Array, source: Uint8Array, opacity: number) {
  const pitch = positions[m.path]
  if (pitch) wells(m, pitch, out, ramps, source, opacity)
  else if (m.path.startsWith('ItemWindow.ItemWindow_DF_Frame')) iconEdge(m, out, ramps, source)
  else if (m.path === 'InventoryWnd.Inventory_DF_EquipBg') dais(m, out, ramps, source, opacity)
  else return false
  return true
}
