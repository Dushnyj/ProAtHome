import { failure } from '../messages.ts'
import { parseSettings, standardProgress, type Settings } from './settings.ts'
import { pixel, rgb, writeLabel, type RGB } from './raster.ts'
import { frameBytes, steps, totalFrames } from './profile.ts'
import { sector, standardFrame } from './reference.ts'

export function checkFrame(frame: number) {
  if (!Number.isInteger(frame) || frame < 0 || frame >= totalFrames) throw failure(
    'Кадр вне диапазона 0–368.',
    'Frame index outside the range 0–368.', RangeError)
}

function shadeAlpha(s: Settings, frame: number) {
  return 255 * s.shadeOpacity / 100 * (s.fade ? 1 - 0.58 * frame / (steps - 1) : 1)
}

// Only the clean game's sector contributes geometry. No pixels from the user's overlay.
function shade(out: Uint8Array, s: Settings, frame: number) {
  const opacity = shadeAlpha(s, frame)
  if (!opacity) return
  const color = rgb(s.shadeColor)
  const mask = s.style === 'radial' ? sector(frame) : undefined
  for (let p = 0; p < 1024; p++) {
    if (mask && !mask[4 * (s.direction === 'clockwise' ? p : p ^ 31) + 3]) continue
    pixel(out, p * 4, color, opacity)
  }
}

function accent(s: Settings, elapsed: number, normal: string) {
  return rgb(s.nearReady && elapsed >= 88 ? s.nearColor : normal)
}

// Walk concentric square rails starting at 12 o'clock. One visit per pixel, including corners.
function progress(out: Uint8Array, s: Settings, frame: number, elapsed: number) {
  const color = accent(s, elapsed, s.outlineColor)
  const tip: RGB = [160 + (color[0] >> 2), 160 + (color[1] >> 2), 160 + (color[2] >> 2)]
  for (let r = 0; r < s.thickness; r++) {
    const edge = 31 - 2 * r, span = edge * 4
    const lit = Math.round(span * frame / (steps - 1))
    for (let t = 0; t < span; t++) {
      const u = (t + Math.ceil(edge / 2)) % span
      const x = r + Math.min(u, edge, Math.max(0, 3 * edge - u))
      const y = r + Math.min(Math.max(0, u - edge), edge, 4 * edge - u)
      const i = (32 * y + (s.direction === 'clockwise' ? x : 31 - x)) * 4
      if (t === Math.max(0, lit - 1)) pixel(out, i, tip)
      else if (t < lit) pixel(out, i, color)
      else pixel(out, i, [5, 9, 16], 221)
    }
  }
}

// Signed distance in pixels from the moving edge, positive on the shaded side.
// Sample pixel centers so mirrored directions cover exactly the same area.
function boundary(s: Settings, t: number): (x: number, y: number) => number {
  if (s.style === 'horizon') {
    const edge = 32 * t
    switch (s.horizonDirection) {
      case 'up': return (_, y) => 31.5 - y - edge
      case 'down': return (_, y) => y + 0.5 - edge
      case 'right': return x => x + 0.5 - edge
      case 'left': return x => 31.5 - x - edge
    }
  }
  switch (s.shutterDirection) {
    case 'horizontal': return x => Math.abs(x - 15.5) - 16 * t
    case 'vertical': return (_, y) => Math.abs(y - 15.5) - 16 * t
    case 'diagonal': {
      // The two remaining triangles must cover 1 - t, not (1 - t)².
      const edge = 32 * (1 - Math.sqrt(1 - t))
      return (x, y) => (Math.abs(x + y - 31) - edge) * Math.SQRT1_2
    }
  }
}

const clamp = (value: number) => Math.max(0, Math.min(1, value))
function reveal(out: Uint8Array, s: Settings, frame: number, elapsed: number) {
  if (frame === 0) return shade(out, s, frame)
  if (frame === steps - 1) return
  const t = frame / (steps - 1)
  const distance = boundary(s, t)
  const opacity = shadeAlpha(s, frame), background = rgb(s.shadeColor)
  const line = accent(s, elapsed, s.lineColor)
  const strength = clamp(32 * Math.min(t, 1 - t))
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const d = distance(x, y)
    const i = 4 * (y * 32 + x)
    const shaded = opacity * clamp(0.5 + d)
    // Convolve the luminous strip with a one-texel box. Its peak stays lit
    // even midway between rows; the two ramps trade equal amounts of light.
    const edge = Math.abs(d) - s.lineWidth / 2
    const coverage = strength * (s.lineGlow
      ? (2 * clamp(1 - edge) + clamp(2 - edge)) / 3
      : clamp(0.5 - edge))
    if (!coverage) {
      pixel(out, i, background, shaded)
      continue
    }
    // Source-over, storing straight RGB for the DXT3 encoder.
    const front = 255 * coverage, back = shaded * (1 - coverage)
    const alpha = front + back
    if (alpha < 0.5) continue
    for (let c = 0; c < 3; c++) out[i + c] = Math.round((line[c]! * front + background[c]! * back) / alpha)
    out[i + 3] = Math.round(alpha)
  }
}

const pulse = [0.56, 0.93, 1, 0.88, 0.72, 0.58, 0.41, 0.26, 0.12]
function ready(s: Settings, index: number) {
  const out = new Uint8Array(frameBytes)
  if (s.finish === 'none' || !s.intensity) return out
  const color = rgb(s.finishColor)
  const peak = pulse[index]! * s.intensity * 255 / 100
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const edge = Math.min(x, y, 31 - x, 31 - y)
    const i = 4 * (y * 32 + x)
    if (s.finish === 'outline') {
      if (edge < s.thickness) pixel(out, i, color, peak)
    } else if (s.finish === 'glow') {
      const distance = Math.abs(edge - 1.5)
      pixel(out, i, color, peak * Math.min(1, Math.exp((1 - distance) / 2.4)))
    } else {
      pixel(out, i, color, peak * (0.72 + 0.28 * edge / 15))
    }
  }
  return out
}

export function paint(s: Settings, frame: number) {
  if (frame >= steps) return s.finish === 'original' ? standardFrame(frame) : ready(s, frame - steps)
  if (standardProgress(s)) return standardFrame(frame)
  const out = new Uint8Array(frameBytes)
  const elapsed = Math.floor(frame * 100 / steps)
  if (s.style === 'horizon' || s.style === 'shutter') {
    reveal(out, s, frame, elapsed)
  } else if (s.style !== 'none') {
    shade(out, s, frame)
    if (s.style === 'outline') progress(out, s, frame, elapsed)
  }
  if (s.numbers !== 'none') writeLabel(out, s, elapsed)
  return out
}

/** Offline preview uses the same reference as the editor, without a DXT round trip. */
export function demoPreview(settings: Settings | null, frame: number) {
  checkFrame(frame)
  return settings === null ? standardFrame(frame) : paint(parseSettings(settings), frame)
}
