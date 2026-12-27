import { frameBytes } from './profile.ts'
import { standardIndicator, untouchedIndicator, type Indicator, type State } from './settings.ts'
import { defaultInk, relief, side } from './symbols.ts'

// Sample strokes at quarter-pixel precision, then reduce once to 16 px.
const samples = 4
const rgb = (hex: string) => {
  const packed = Number.parseInt(hex.slice(1), 16)
  return [packed >> 16, packed >> 8 & 255, packed & 255] as const
}
const clamp = (x: number) => Math.max(0, Math.min(1, x))
type Ink = readonly [number, number, number]

function shade(ink: Ink, light: number, out: Float32Array, i: number) {
  const reflection = clamp(light - 1)
  const amount = Math.min(1, light) - reflection
  for (let c = 0; c < 3; c++) out[i + c] = amount * ink[c]! + 255 * reflection
}

// A source texel is never sampled outside the client crop. Keep colors straight
// until compositing; transparent RGB must not leak into reductions or the halo.
function artwork(stock: Uint8Array, s: Indicator, state: State, n: number, inset: number) {
  const rgba = new Float32Array(n * n * 4)
  const alpha = new Float32Array(n * n)
  const shape = s.symbol === 'standard' || s.symbol === 'unchanged' || s.symbol === 'custom' ? null : relief(s.symbol)
  const upload = s.symbol === 'custom' ? Uint8Array.from(atob(s.custom!), c => c.charCodeAt(0)) : null
  const pixels = upload ?? stock
  const width = shape ? side : upload ? 32 : 16
  const origin = upload ? 0 : 1
  const ink = rgb(s.color ?? defaultInk[state])
  // Coverage filtering preserves fine details at fractional scale factors.
  const scale = width / (n - 2 * inset)
  const spans = Array.from({ length: n }, (_, p) => {
    const start = Math.max(0, (p - inset) * scale)
    const end = Math.min(width, (p + 1 - inset) * scale)
    return { start, end }
  })
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const p = y * n + x, i = p * 4
    const u = spans[x]!, v = spans[y]!
    let a = 0, r = 0, g = 0, b = 0, tone = 0
    for (let sy = Math.floor(v.start); sy < v.end; sy++) {
      const dy = Math.min(v.end, sy + 1) - Math.max(v.start, sy)
      for (let sx = Math.floor(u.start); sx < u.end; sx++) {
        const area = dy * (Math.min(u.end, sx + 1) - Math.max(u.start, sx))
        if (shape) {
          const value = shape[sy * side + sx]!
          if (value < 0) continue
          tone += area * value
          a += area
        } else {
          const from = 4 * ((sy + origin) * 32 + sx + origin)
          const weight = area * pixels[from + 3]! / 255
          r += weight * pixels[from]!
          g += weight * pixels[from + 1]!
          b += weight * pixels[from + 2]!
          a += weight
        }
      }
    }
    if (!a) continue
    alpha[p] = clamp(a / (scale * scale))
    if (shape) {
      shade(ink, tone / a, rgba, i)
    } else if (s.color) {
      const light = (.299 * r + .587 * g + .114 * b) / (a * 255)
      const pigment = upload ? .38 + .62 * Math.sqrt(light) :
        Math.sqrt(Math.max(r, g, b) / (a * 255)) + .9 * clamp((light - .55) / .45)
      shade(ink, pigment, rgba, i)
    } else {
      rgba[i] = r / a
      rgba[i + 1] = g / a
      rgba[i + 2] = b / a
    }
  }
  return { rgba, alpha }
}

// Circular dilation in quarter-pixel space. Unlike a square max filter this
// follows diagonals and concave contours and keeps the width uniform.
function outline(input: Float32Array, n: number, radius: number) {
  if (!radius) return input
  const out = input.slice()
  const disk: number[] = []
  for (let y = -radius; y <= radius; y++) {
    const width = Math.floor(Math.sqrt(radius * radius - y * y))
    for (let x = -width; x <= width; x++) disk.push(x, y)
  }
  for (let p = 0; p < input.length; p++) {
    let a = input[p]!
    const x = p % n, y = Math.floor(p / n)
    for (let j = 0; j < disk.length && a < 1; j += 2) {
      const u = x + disk[j]!, v = y + disk[j + 1]!
      if (u >= 0 && u < n && v >= 0 && v < n) a = Math.max(a, input[v * n + u]!)
    }
    out[p] = a
  }
  return out
}

export function render(stock: Uint8Array, s: Indicator, state: State) {
  if (standardIndicator(s) || untouchedIndicator(s)) return stock
  const out = new Uint8Array(frameBytes)
  if (!s.visible || !s.opacity) return out
  const first = 1 + Math.floor((16 - s.size) / 2)
  const n = samples * s.size
  // Keep the original in its full footprint unless a stroke needs room.
  const inset = Math.min(n * .20, samples * s.stroke)
  const { rgba, alpha } = artwork(stock, s, state, n, inset)
  const edge = outline(alpha, n, s.stroke * samples)
  const stroke = rgb(s.strokeColor)
  for (let y = 0; y < s.size; y++) for (let x = 0; x < s.size; x++) {
    let r = 0, g = 0, b = 0, weight = 0
    for (let j = 0; j < samples; j++) for (let k = 0; k < samples; k++) {
      const p = (y * samples + j) * n + x * samples + k
      const fill = alpha[p]!, border = edge[p]! - fill
      weight += edge[p]!
      r += fill * rgba[4 * p]! + border * stroke[0]
      g += fill * rgba[4 * p + 1]! + border * stroke[1]
      b += fill * rgba[4 * p + 2]! + border * stroke[2]
    }
    if (!weight) continue
    const to = 4 * ((y + first) * 32 + x + first)
    out[to] = Math.round(r / weight)
    out[to + 1] = Math.round(g / weight)
    out[to + 2] = Math.round(b / weight)
    out[to + 3] = Math.round(255 * s.opacity / 100 * weight / (samples * samples))
  }
  return out
}
