import { unzlibSync } from 'fflate'
import artwork from '../../assets/marker/artwork.json' with { type: 'json' }
import type { MarkerPart, MarkerPreset, MarkerSettings } from './settings.ts'

type Ink = Record<MarkerPart, string>
export const palettes: Record<MarkerPreset, Ink> = {
  standard: { ring: '#419FFF', arrows: '#69C5FF', glow: '#268FFF', flash: '#4DABFF' },
  orbit:    { ring: '#40ECFF', arrows: '#FFE487', glow: '#229CF6', flash: '#A8FAFF' },
  compass:  { ring: '#FFBD55', arrows: '#FFF1B6', glow: '#DD682F', flash: '#FFB24C' },
  lunar:    { ring: '#9063FF', arrows: '#FFE2A3', glow: '#8251FF', flash: '#DFB9FF' },
  lotus:    { ring: '#23EAA6', arrows: '#FFE38F', glow: '#2093A6', flash: '#FFC2DB' },
  rune:     { ring: '#FF5725', arrows: '#FFCD55', glow: '#EC351C', flash: '#FF864D' },
  pulse:    { ring: '#FF486D', arrows: '#FFEBED', glow: '#CF194B', flash: '#FF8199' },
  eclipse:  { ring: '#FF7ECA', arrows: '#FFD476', glow: '#A231D3', flash: '#FCAF71' },
}

const { max, min, hypot, exp } = Math
const sat = (v: number) => min(1, max(0, v))

// Native masks are supersampled offline in tools/bake-marker.ts. Downsample
// by area for a small in-editor proof; never rescale that proof for writing.
function plate(src: string, side: number) {
  const values = unzlibSync(Uint8Array.from(atob(src), c => c.charCodeAt(0)))
  const scale = Math.sqrt(values.length) / side
  if (!Number.isInteger(scale) || scale < 1) throw Error('Invalid marker mask scale')
  const result = new Float32Array(side * side)
  for (let y = 0, index = 0; y < side; y++) for (let x = 0; x < side; x++, index++) {
    let light = 0
    for (let v = 0; v < scale; v++) {
      const row = ((y * scale + v) * side + x) * scale
      for (let u = 0; u < scale; u++) light += values[row + u]!
    }
    result[index] = light / (255 * scale * scale)
  }
  return result
}

function atmosphere(part: 'glow' | 'flash', preset: MarkerPreset, side: number) {
  const result = new Float32Array(side * side)
  const width = preset === 'pulse' ? .036 : preset === 'orbit' ? .055 : .084
  for (let i = 0; i < result.length; i++) {
    const x = ((i % side) + .5) * 2 / side - 1, y = (Math.floor(i / side) + .5) * 2 / side - 1
    const r = hypot(x, y)
    if (r > .9) continue
    const d = (r - .59) / width
    result[i] = part === 'glow' ? .65 * exp(-d * d) + .22 * exp(-.28 * d * d) :
      .68 * exp(-r * r * 9) + .26 * exp(-Math.abs(r - .2) * 44)
  }
  return result
}
const shapes = new Map<MarkerPart, { preset: MarkerPreset; values: Float32Array }>()
function master(part: MarkerPart, preset: Exclude<MarkerPreset, 'standard'>, side: number) {
  const last = shapes.get(part)
  if (last?.preset === preset && last.values.length === side * side) return last.values
  const values = part === 'ring' || part === 'arrows'
    ? plate(artwork[preset][part], side) : atmosphere(part, preset, side)
  shapes.set(part, { preset, values })
  return values
}

function lookup(data: Uint8Array | Float32Array, side: number, x: number, y: number, stride: number, channel = 0) {
  if (x < 0 || y < 0 || x >= side - 1 || y >= side - 1) return 0
  const u = Math.floor(x), v = Math.floor(y), k = (u + v * side) * stride + channel
  const dx = x - u, dy = y - v, j = k + side * stride
  return (data[k]! * (1 - dx) + data[k + stride]! * dx) * (1 - dy) +
    (data[j]! * (1 - dx) + data[j + stride]! * dx) * dy
}

export function paintMarker(part: MarkerPart, s: MarkerSettings, side: number, base: Uint8Array) {
  const gain = s.visible[part] ? s.brightness * .01 * (part === 'glow' || part === 'flash' ? s[part] * .01 : 1) : 0
  const stock = s.preset === 'standard'
  const color = s.colors[part]
  if (stock && gain === 1 && s.size === 100 && !color) return base
  const mask = s.preset === 'standard' || !gain ? undefined : master(part, s.preset, side)
  const rgb = parseInt((color ?? palettes[s.preset][part]).slice(1), 16)
  const red = rgb >> 16, green = rgb >> 8 & 255, blue = rgb & 255
  const out = new Uint8ClampedArray(base.length)
  const half = (side - 1) / 2, zoom = 100 / s.size
  for (let y = 0, i = 0; y < side; y++) for (let x = 0; x < side; x++, i += 4) {
    // All four DXT1 maps are opaque additive sprites. Black is zero light.
    out[i + 3] = 255
    if (!gain) continue
    const u = (x - half) * zoom + half, v = (y - half) * zoom + half
    let amount: number, highlight: number
    if (mask) {
      amount = s.size === 100 ? mask[i / 4]! : lookup(mask, side, u, v, 1)
      highlight = sat((amount - .84) * 2.3) * max(red, green, blue) / 255
    } else {
      const r = lookup(base, side, u, v, 4), g = lookup(base, side, u, v, 4, 1), b = lookup(base, side, u, v, 4, 2)
      if (!color) {
        out[i] = r * gain; out[i + 1] = g * gain; out[i + 2] = b * gain
        continue
      }
      amount = max(r, g, b) / 255
      highlight = min(r, g, b) / 255 * max(red, green, blue) / 255
    }
    out[i] = (red * amount + (255 - red) * highlight) * gain
    out[i + 1] = (green * amount + (255 - green) * highlight) * gain
    out[i + 2] = (blue * amount + (255 - blue) * highlight) * gain
  }
  return new Uint8Array(out.buffer)
}
