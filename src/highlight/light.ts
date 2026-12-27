import type { PersistentSettings, SlotSide } from './persistent.ts'

export type Ink = readonly [number, number, number]
export function rgb(hex: string): Ink {
  if (typeof hex !== 'string' || !/^#[\da-f]{6}$/i.test(hex)) throw TypeError('Expected #RRGGBB')
  const n = parseInt(hex.slice(1), 16)
  return [n >> 16, n >> 8 & 255, n & 255]
}

const { abs, max, min, cos, exp } = Math
export const tau = 2 * Math.PI
export const clamp = (n: number) => min(1, max(n, 0))
export const bell = (n: number) => exp(-n * n)
export const wrap = (t: number) => t - Math.round(t)
export const wave = (t: number) => .5 + .5 * cos(tau * t)

// Integrate moving light across part of a native exposure. At 8–9 fps a point
// on the outside edge moves almost ten texels between frames. Never blur the
// actual trim or sample neighbouring icons to smooth that motion.
export function sweep(distance: number, radius: number, travel: number) {
  return .4 * bell(distance / radius) +
    .3 * (bell((distance - travel) / radius) + bell((distance + travel) / radius))
}

// Clockwise path length along a square. Use the same length step at seams,
// including frame 12 → 0. A polar angle would speed up at every corner.
export function squarePosition(x: number, y: number) {
  const z = max(abs(x), abs(y))
  if (!z) return 0
  if (abs(x) > abs(y)) return x > 0 ? .375 + y / (8 * z) : .875 - y / (8 * z)
  return y < 0 ? .125 + x / (8 * z) : .625 - x / (8 * z)
}

// Both persistent overlays use a 32px texture, but the client reads only
// the top-left 26px square of a charge. Never paint the DXT padding.
export function slotPainter(s: PersistentSettings, side: SlotSide) {
  const base = rgb(s.color), accent = rgb(s.accent), line = s.keyline && rgb(s.keyline)
  // Straight alpha on disk. Accumulate shade, keyline, halo and specular in
  // premultiplied space, then scale opacity once for the whole overlay.
  let a = 0, red = 0, green = 0, blue = 0
  function over(alpha: number, cr: number, cg: number, cb: number) {
    const rest = 1 - alpha
    red = cr * alpha + rest * red
    green = cg * alpha + rest * green
    blue = cb * alpha + rest * blue
    a = alpha + rest * a
  }
  function ink(alpha: number, highlight = 0) {
    const k = clamp(highlight), m = 1 - k
    over(clamp(alpha), m * base[0] + k * accent[0], m * base[1] + k * accent[1], m * base[2] + k * accent[2])
  }
  function key(alpha: number) {
    if (line) over(clamp(alpha), line[0], line[1], line[2])
  }
  function render(paint: (x: number, y: number) => void) {
    const rgba = new Uint8ClampedArray(32 * 32 * 4)
    if (!s.opacity) return new Uint8Array(rgba.buffer)
    for (let y = s.inset; y < side - s.inset; y++) for (let x = s.inset; x < side - s.inset; x++) {
      red = green = blue = 0
      a = s.shade / 100
      paint(x + .5 - side / 2, y + .5 - side / 2)
      const i = 4 * (y * 32 + x)
      rgba[i+3] = 255 * a * s.opacity / 100
      if (!rgba[i+3]) continue
      rgba[i] = red / a
      rgba[i+1] = green / a
      rgba[i+2] = blue / a
    }
    return new Uint8Array(rgba.buffer)
  }
  return { ink, key, render }
}
