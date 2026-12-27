import { unzlibSync } from 'fflate'
import art from '../../assets/theme/moon.json' with { type: 'json' }
import type { Material } from './materials.ts'
import { panel, trim, accent, decor } from './artwork.ts'
import { cover, shader } from './moon-paint.ts'

// A single, hand-drawn master covers the four separate interchangeable
// title textures and the lower nine-slice. The two 8px stretches and the
// middle of the body must be plain: even a one-pixel motif would repeat.
let stencil: Uint8Array | undefined
const strips: Record<string, number> = {
  Left: 0, Tile: 32, Center: 40, Right: 176,
}

// The same narrow extrusion borders the character window and the shortcut
// bars. Only the end caps may carry stones: the game stretches the middle.
function handle(m: Material, out: Uint8Array, ramps: Uint8Array, source: Uint8Array) {
  const horizontal = m.path.includes('_Hor_')
  const head = /_(Top|Left)$/.test(m.path)
  const foot = /_(Bottom|Right)$/.test(m.path)
  const tint = shader(out, ramps)
  for (let x = 0; x < 16; x++) for (let y = 0; y < 8; y++) {
    const i = 4 * (horizontal ? x * m.width + y : y * m.width + x)
    if (!source[i + 3]) continue
    const end = head ? y : foot ? 7 - y : 8
    const d = Math.min(end, x)
    if (d < 2) tint(i, panel, 42)
    else if (d === 2) tint(i, trim, foot && x > 2 ? 85 : 149)
    else if (d === 3) tint(i, trim, 56)
    else {
      tint(i, panel, 96 + 47 * Math.max(0, 1 - Math.abs(x - 6) / 5))
      tint(i, trim, 115, .45 * cover(Math.abs(x - 4)))
      tint(i, accent, 125, .32 * cover(Math.abs(x - 13)))
    }
    const cut = Math.abs(x - 5) * .84 + Math.abs(end - 4)
    if (cut < 3) {
      tint(i, panel, 42, cover(cut - 2.45))
      tint(i, decor, (head ? 114 : 85) - 13 * (x - 5), cover(cut - 1.94))
      tint(i, accent, x < 5 ? 167 : 99, cover(cut - 1))
    }
  }
}

export function moonFrame(m: Material, out: Uint8Array, ramps: Uint8Array, source: Uint8Array, opacity: number) {
  if (/^Frames\.Frame_DF_(Hor|Ver)_Small_/.test(m.path)) {
    handle(m, out, ramps, source)
    return true
  }
  const title = m.path.startsWith('Frames.Frame_DF_Hor_Large_')
  const body = m.path.startsWith('Windows.Windows_DF_Large_Bg') &&
    (m.file === 'bars' || m.path.endsWith('_Opaque'))
  if (!title && !body) return false
  const offset = title ? strips[m.path.slice(m.path.lastIndexOf('_') + 1)] : 0
  if (offset === undefined) return false
  if (!stencil) {
    stencil = unzlibSync(Uint8Array.from(atob(art.data), c => c.charCodeAt(0)))
    if (stencil.length !== art.width * art.height * 6) throw Error('Invalid moon relief')
  }
  const tone = (role: number, level = 128) => 4 * (role + level)
  const pigments = [tone(panel), tone(trim), tone(accent), tone(decor)]
  const base = m.path.endsWith('Darker') ? 107 : 128
  const face = body ? source[4 * (64 * m.width + 64) + 3]! : 0
  // Fully cut away all native decoration, including the hidden RGB of
  // transparent texels. Never pick up old bronze color during filtering.
  out.fill(0)
  for (let y = 0; y < (title ? 38 : m.height); y++) {
    for (let x = 0; x < m.width; x++) {
      const i = (y * m.width + x) * 4
      if (!source[i + 3]) continue
      const u = title ? x + offset : x < 64 ? x : x + art.width - 128
      const v = title ? y : y + 38
      const j = (v * art.width + u) * 6
      const metal = stencil[j + 5]!
      const side = Math.min(x, m.width - 1 - x)
      const foot = 127 - y
      // Only enamel behind the filigree fades. The center must stay flat
      // under any horizontal / vertical stretch and match the color picker.
      const inside = body && side >= 7 && foot >= 7
      const depth = Math.min(side - 7, foot - 7)
      const edge = Math.max(0, 8 - depth)
      const level = Math.max(0, base - edge * 4 - Math.max(0, 19 - y) * 2)
      const a = inside ? Math.min(255, face + Math.max(0, 16 - y) + edge * 2) * opacity / 100 : 0
      const enamel = (1 - metal / 255) * a
      const total = metal + enamel
      out[i + 3] = Math.round(total)
      if (!total) continue
      for (let c = 0; c < 3; c++) {
        let color = stencil[j + 4]! * 255
        for (let k = 0; k < pigments.length; k++) color += stencil[j + k]! * ramps[pigments[k]! + c]!
        out[i + c] = Math.min(255, Math.round((color / 255 * metal + ramps[tone(panel, level) + c]! * enamel) / total))
      }
    }
  }
  return true
}
