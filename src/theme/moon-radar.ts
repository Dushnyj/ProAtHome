import { unzlibSync } from 'fflate'
import kitten from '../../assets/theme/radar-cat.json' with { type: 'json' }
import type { Material } from './materials.ts'
import { accent, button, decor, panel, trim } from './artwork.ts'
import { cover, shader } from './moon-paint.ts'

type Ink = ReturnType<typeof shader>
const { abs, atan2, cos, hypot, max, min, PI, round } = Math
const turn = PI * 2

// The static metalwork is on Highlight. Ticks and the N are on Ring, which
// rotates independently. The top-left of both cuts is (38,38) in RadarMapWnd.
function bezel(i: number, x: number, y: number, r: number, ink: Ink) {
  const phi = atan2(x, -y)
  const key = (-.56 * x - .83 * y) / r
  const glint = max(0, cos(5 * phi + .87)) ** 14
  const light = 105 + 28 * key + glint * 46
  // A recessed enamel channel between two polished silver lips. Counter-
  // lighting on the inner bevel keeps the recess legible on a dark map.
  ink(i, panel, 78)
  ink(i, trim, 112 - 37 * key, cover(abs(r - 70.95) - .55))
  ink(i, trim, 71, cover(abs(r - 72.1) - .55))
  ink(i, decor, 106 - 31 * key + glint * 36, cover(abs(r - 73.05) - .48))
  ink(i, button, 95 - 22 * key, cover(abs(r - 75.95) - 2))
  ink(i, accent, 49 + 21 * key, cover(abs(r - 75.9) - 1.15))
  ink(i, trim, light * .78, cover(abs(r - 78.9) - 1.15))
  ink(i, decor, light + 8, cover(abs(r - 79.57) - .52))
  ink(i, trim, 58 + key * 22, cover(abs(r - 80.69) - .55))

  // Anchored at the south pole, the moon rests in a dark cabochon and
  // a narrow silver saddle; the live map never has to give up a texel.
  const v = r - 75.95
  const u = (phi - round(phi / (PI / 2)) * (PI / 2)) * 76
  const s = abs(u)
  if (s < 23) {
    const leaf = abs(v) - max(0, 3.35 - .16 * s)
    ink(i, panel, 51, cover(leaf - .74))
    ink(i, trim, light + (v > 0 ? 14 : -18), cover(leaf))
    ink(i, button, 76, cover(leaf + 1.05))
    if (y > 69) {
      const d = hypot(u, v)
      ink(i, panel, 37, cover(d - 5.45))
      ink(i, decor, 113 + v * 11, cover(d - 4.89))
      ink(i, accent, 43 + v * 6, cover(d - 3.95))
      ink(i, decor, 174, cover(max(d - 3.43, 3.2 - hypot(u + 1.65, v + 1.26))))
    } else if (y < -69) {
      // The N passes over this seat at rest: flank it instead of printing
      // a stone behind the letter. At other headings the socket is empty.
      ink(i, button, 76 + 4 * v, cover(max(s - 6, abs(v) - 3.13)))
      ink(i, accent, 110, cover(max(abs(v) - 1.65, s + v * 1.32 - 1.12)))
      ink(i, accent, 133, cover(abs(s - 9 - abs(v) * 1.77) - .78))
    } else {
      const gem = abs(v) + s * .54
      ink(i, panel, 52, cover(gem - 4.65))
      ink(i, trim, 127 - v * 8, cover(gem - 3.97))
      const face = s + .25 < abs(v) * 1.4 ? v < 0 ? 163 : 102 : u < 0 ? 121 : 48
      ink(i, accent, face, cover(gem - 3.02))
      ink(i, decor, 235, cover(hypot(u + 1.28, v + .85) - .8))
    }
  } else {
    // Recessed indices sit in the dark enamel, separate from the rotating
    // compass scale. Longer silver marks alternate with short violet cuts.
    const sector = phi / turn * 48
    const major = round(sector) % 3 === 0
    const distance = abs(sector - round(sector)) * (turn * 76 / 48)
    const cut = max(distance - (major ? .78 : .49), abs(v) - (major ? 1.88 : 1.06))
    ink(i, major ? trim : accent, major ? light : 78 + 17 * key, cover(cut))
    const middle = PI * 19 - s
    if (middle < 29) {
      const recess = abs(v) - (1 - middle / 29) * 2.92
      ink(i, trim, 107 - 13 * v, cover(recess - .39))
      ink(i, panel, 106, cover(recess + .61))
      const pin = abs(v) * 1.32 + middle * .22
      ink(i, accent, 113, cover(pin - 2.22))
      ink(i, decor, 153, cover(pin - 1.29))
    }
  }
}

// The socket is a separate layer shared by zoom, recommendations and stream.
// Do not modify the glyphs inside the recommendation/stream control.
function socket(i: number, x: number, y: number, radius: number, ink: Ink) {
  const d = hypot(x, y)
  const l = (-x * .56 - y * .83) / max(d, 1)
  ink(i, panel, 69)
  ink(i, trim, 112 - l * 34, cover(abs(d - radius + 1.96) - .61))
  ink(i, trim, 118 + l * 53, cover(abs(d - radius - .04) - .84))
  ink(i, decor, 162, .64 * cover(abs(d - radius - .04) - .45) * max(0, l))
}

function control(m: Material, i: number, x: number, y: number, ink: Ink) {
  const option = m.path.includes('OptionBtn')
  const over = m.path.endsWith('_Over'), pressed = m.path.endsWith('_Down')
  const radius = option ? 12 : 10
  const u = x - radius, v = y - radius
  const d = hypot(u, v)
  const t = pressed ? -v : v
  ink(i, panel, 63)
  ink(i, over ? accent : button, 105 - 44 * t / radius, cover(d - radius + .68))
  ink(i, trim, 115 - 4 * (u + t), .4 * cover(abs(d - radius + 2.45) - .68))
  // Bevelled hammer on a 45° handle; no halo from the old engraved tool.
  const level = pressed ? 119 : 165
  const dy = v - Number(pressed)
  if (option) {
    const a = (u - dy) * Math.SQRT1_2, b = (u + dy) * Math.SQRT1_2
    const handle = max(abs(a) - 1.17, abs(b - 2.45) - 5.14)
    const head = max(abs(b + 3.05) - 2.03, abs(a) - 4.94, b + .53 * a - .16)
    ink(i, decor, level - 5 * a, cover(min(handle, head)))
    ink(i, trim, 113, cover(max(abs(a) - 1.07, abs(b + 3.05) - 1.96)))
  } else {
    const cross = m.path.includes('Plus') ? min(abs(u), abs(dy)) : abs(dy)
    ink(i, decor, level, cover(max(cross - 1, hypot(u, dy) - 5.35)))
  }
}

let sprite: Uint8Array | undefined

// The cat sits on the fixed Highlight, not the rotating compass. Its
// transparent whiskers and tail extend past the old rim, never onto the map.
// Use straight-alpha source-over: the UTX and the preview both store RGBA8.
function placeCat(out: Uint8Array, stride: number) {
  sprite ??= unzlibSync(Uint8Array.from(atob(kitten.data), c => c.charCodeAt(0)))
  const { left, top, width, height } = kitten
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const j = (y * width + x) * 4
    const a = sprite[j + 3]!
    if (!a) continue
    const i = ((top + y) * stride + left + x) * 4
    const back = out[i + 3]! * (1 - a / 255)
    for (let c = 0; c < 3; c++) out[i + c] = round((sprite[j + c]! * a + out[i + c]! * back) / (a + back))
    out[i + 3] = round(a + back)
  }
}

export function moonRadar(m: Material, out: Uint8Array, ramps: Uint8Array, source: Uint8Array, opacity: number) {
  const ink = shader(out, ramps)
  const glass = m.path.endsWith('_Highlight')
  const compass = m.path.endsWith('_DF_Ring')
  const rim = /btn_ring$/i.test(m.path)
  const face = /_(Plus|Minus|Option)Btn(_Over|_Down)?$/.test(m.path)
  if (!(glass || compass || rim || face)) return
  const size = rim ? m.width === 32 ? 27 : 34 : face ? 24 : 180
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * m.width + x) * 4
    const a = source[i + 3]!
    if (!a) continue
    // The base colour pass may have classified the old bronze recess as
    // window fill. Only the glass is allowed to change this native mask.
    out[i + 3] = a
    const u = x + .5, v = y + .5
    if (glass) {
      const r = hypot(u - 90, v - 90)
      if (r < 69) {
        // Keep the stock reflection and all marker detail.
        out[i] = source[i]!
        out[i + 1] = source[i + 1]!
        out[i + 2] = source[i + 2]!
        out[i + 3] = round(a * opacity / 100)
      } else if (r < 82) bezel(i, u - 90, v - 90, r, ink)
      else ink(i, panel, 0)
    } else if (compass) {
      if (y < 27 && abs(x - 90) < 11) ink(i, decor, source[i]!)
      else ink(i, decor, 119)
    } else if (rim) {
      const center = size === 27 ? 12.5 : 15
      socket(i, u - center, v - center, center - 2.08, ink)
    } else control(m, i, u, v, ink)
  }
  if (glass) placeCat(out, m.width)
}
