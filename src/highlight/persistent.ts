import { rgb, squarePosition, type Ink } from './light.ts'
import { drawShot, shotDefaults } from './shot.ts'

// Transparent, straight-alpha overlays. All measurements are in game texels.
// In particular an auto-shot is NOT a reduced 32px item: its inner bevel is
// one pixel from the outside edge, rather than two for a skill.
export const persistentDesigns = [
  'outline', 'corners', 'bevel', 'shade', 'underline', 'pulse', 'flow', 'comet', 'glint', 'reflection',
] as const
export type PersistentDesign = typeof persistentDesigns[number]
export type SlotSide = 26 | 32

type Style = {
  color: string
  accent: string
  keyline: string | null
  thickness: number
  inset: number
  opacity: number
  shade: number
}
export type PersistentSettings = Style & (
  { design: 'outline' | 'bevel' | 'shade' | 'underline' } |
  { design: 'corners'; length: number } |
  { design: 'pulse'; minimum: number } |
  { design: 'flow' | 'reflection'; reverse: boolean; strength: number } |
  { design: 'comet'; reverse: boolean; trail: number } |
  { design: 'glint'; reverse: boolean; width: number; strength: number }
)

export const animatedGoldDesigns: ReadonlySet<PersistentDesign> = new Set(['pulse', 'flow', 'comet', 'glint', 'reflection'])

export function persistentDefaults(design: PersistentDesign, side: SlotSide = 32): PersistentSettings {
  if (side === 26) return shotDefaults(design)
  const base: Style = { color: '#DDBD7D', accent: '#FFF5CB', keyline: '#221B13',
    thickness: 1, inset: 0, opacity: 100, shade: 0 }
  switch (design) {
    case 'outline': return { ...base, design, color: '#ECD498', opacity: 89 }
    case 'corners': return { ...base, design, color: '#D5BD95', accent: '#FFF5CC', length: 9 }
    case 'bevel': return { ...base, design, color: '#B58A4D', accent: '#F9E4AC', shade: 6 }
    case 'shade': return { ...base, design, color: '#867967', accent: '#ECE0C9', shade: 17 }
    case 'underline': return { ...base, design, color: '#A68543', accent: '#FFE79A' }
    case 'pulse': return { ...base, design, color: '#CF9746', minimum: 46, shade: 4 }
    case 'flow': return { ...base, design, color: '#627C93', accent: '#E4F7FF', keyline: '#192229',
      strength: 100, reverse: false, shade: 3 }
    case 'comet': return { ...base, design, color: '#BC8C47', accent: '#FFFFDC', reverse: false, trail: 38, shade: 4 }
    case 'glint': return { ...base, design, color: '#9CA6B1', accent: '#F7FAFF', strength: 94,
      keyline: '#222126', width: 11, reverse: false, shade: 5 }
    case 'reflection': return { ...base, design, color: '#AB956C', accent: '#FFF0BA',
      strength: 95, reverse: false, shade: 2 }
  }
}

function check(n: number, min: number, max: number) {
  if (!Number.isInteger(n) || n < min || n > max) throw RangeError('Highlight range ' + min + '…' + max)
}
export function validatePersistent(s: PersistentSettings, side: SlotSide) {
  if (side !== 26 && side !== 32) throw RangeError('Invalid visible slot size')
  if (!persistentDesigns.includes(s.design)) throw RangeError('Invalid highlight design')
  check(s.opacity, 0, 100)
  check(s.shade, 0, 80)
  check(s.thickness, 1, side === 26 ? 2 : 3)
  check(s.inset, 0, 3)
  if (s.design === 'pulse') check(s.minimum, 10, 95)
  if ('reverse' in s && typeof s.reverse !== 'boolean') throw TypeError('Expected boolean for reverse')
  if ('strength' in s) check(s.strength, 0, 100)
  if (s.design === 'corners') check(s.length, 3, side / 2 - s.inset - 1)
  if (s.design === 'comet') check(s.trail, 24, 75)
  if (s.design === 'glint') check(s.width, 6, 18)
}

const { PI, cos, sin, abs, max, min, exp, floor } = Math
const tau = PI * 2
const sat = (n: number) => min(1, max(0, n))
const unit = (v: number) => v - floor(v)
const smooth = (v: number) => v * v * (3 - 2 * v)
const bell = (v: number) => exp(-v * v)
function blend(a: Ink, b: Ink, t: number): Ink {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

export function renderPersistent(s: PersistentSettings, side: SlotSide, frame: number) {
  check(frame, 0, 12)
  validatePersistent(s, side)
  if (side === 26) return drawShot(s, frame)
  // Retain the original 32px renderer for legacy ToggleEffectG sets.
  const primary = rgb(s.color), accent = rgb(s.accent), dark = s.keyline && rgb(s.keyline)
  const rgba = new Uint8ClampedArray(32 * 32 * 4)
  if (!s.opacity) return new Uint8Array(rgba.buffer)
  const half = side / 2, radius = half - s.inset, width = s.thickness
  const phase = 'reverse' in s && s.reverse ? unit(-frame / 13) : frame / 13
  const pulse = .5 + .5 * cos((phase + .25 / 13) * tau)
  // Legacy G series: its diagonal crosses the centre at index 4.
  const sweep = phase + .185 * sin(phase * PI)
  const shade = s.shade / 100
  const opacity = s.opacity / 100
  const lip = 2
  // Only moving light needs subpixel integration. The square trim itself
  // is deliberately aligned to whole texels, like the stock slot.
  const n = animatedGoldDesigns.has(s.design) ? 3 : 1
  let red = 0, green = 0, blue = 0, alpha = 0
  function deposit(ink: Ink, weight: number) {
    red += ink[0] * weight
    green += ink[1] * weight
    blue += ink[2] * weight
    alpha += weight + (1 - weight) * shade
  }
  function edge(weight: number) {
    if (dark) deposit(dark, weight)
    else alpha += shade
  }

  function sample(x: number, y: number) {
    const a = abs(x), b = abs(y)
    const d = radius - max(a, b)
    const corner = radius - min(a, b)
    if (d < 0) return
    const lit = a > b ? x > 0 : y < 0
    const join = floor(d) === floor(corner)
    // The top and right bevel catch the light; a narrow diagonal joint
    // separates them from the two shaded sides. Keep the centre clear.
    function bevel(light: number) {
      if (d < lip) {
        const shadow = lit ? .21 : .08
        if (join) return deposit(blend(primary, accent, .53 + .47 * light), .74)
        if (!dark) return deposit(primary, shadow)
        return deposit(blend(dark, primary, shadow + .27 * light), lit ? .59 : .43)
      }
      const strength = join ? .84 : lit ? .58 : .17
      return deposit(blend(primary, accent, strength + (1 - strength) * light),
        (lit ? .78 : .66) + .18 * light)
    }
    switch (s.design) {
      case 'outline':
        if (d < width) return deposit(primary, 1)
        if (d < width + 1) return edge(.43)
        break
      case 'corners': {
        const fade = smooth(sat((s.length + .7 - corner) / (s.length * .73)))
        if (d < width) return deposit(blend(primary, accent, fade), .11 + .82 * fade)
        if (d < width + 1) return edge(.54 * fade)
        break
      }
      case 'bevel':
        if (d < lip + width) return bevel(.05)
        break
      case 'shade':
        if (d < width) return edge(.60)
        if (d < width + 1) return deposit(lit ? accent : primary, .67)
        break
      case 'underline': {
        const bottom = radius - y
        const reach = 1 - smooth(sat(bottom / (width + 4)))
        if (bottom < width) return deposit(blend(primary, accent, 1 - (a / radius) ** 3), .93)
        if (d < width && reach > 0) return deposit(primary, reach * .8)
        if (bottom < width + 1) return edge(.58)
        break
      }
      case 'pulse': {
        const gain = s.minimum / 100 + (1 - s.minimum / 100) * pulse
        if (d < width) return deposit(blend(primary, accent, .75 * pulse), .55 + .38 * gain)
        if (d < width + 1) return deposit(primary, .53 * gain)
        if (d < width + 2) return edge(.24)
        break
      }
      case 'flow': {
        if (d < width) {
          const t = smooth(.5 + .5 * sin(tau * (squarePosition(x, y) - phase)))
          return deposit(blend(primary, accent, t * s.strength / 100), .89)
        }
        if (d < width + 1) return edge(.51)
        break
      }
      case 'comet': {
        if (d >= width + 1) break
        const distance = unit(phase + .125 - squarePosition(x, y) + .5) - .5
        const head = bell(distance / .082)
        const tail = distance > 0 ? smooth(sat(1 - distance * 100 / s.trail)) : 0
        if (d < width) return deposit(blend(primary, accent, head), .58 + .39 * max(head, tail * .73))
        return deposit(primary, .08 + .58 * head)
      }
      case 'glint': {
        // A broad diagonal sweep and the subdued raised rim from the
        // original animation, without the opaque wash over the whole icon.
        const reach = radius * 2 + s.width * .67
        const pos = (x - y - (2 * sweep - 1) * reach) / s.width
        const light = (bell(pos * 1.68) + .16 * bell((pos - .38) * 5)) * s.strength / 100
        if (d < lip + width) return bevel(light)
        return deposit(accent, .20 * light)
      }
      case 'reflection': {
        const travel = sin(tau * (phase + .125))
        const dist = (x + .34 * y) / radius
        const light = s.strength / 100 * bell((dist - travel) / .42)
        if (d < lip + width) return bevel(light)
        break
      }
    }
    alpha += shade
  }

  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    red = green = blue = alpha = 0
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) sample(x - half + (i + .5) / n, y - half + (j + .5) / n)
    if (!alpha) continue
    const dst = (y * 32 + x) * 4
    rgba[dst] = red / alpha
    rgba[dst + 1] = green / alpha
    rgba[dst + 2] = blue / alpha
    rgba[dst + 3] = 255 * opacity * alpha / (n * n)
  }
  return new Uint8Array(rgba.buffer)
}
