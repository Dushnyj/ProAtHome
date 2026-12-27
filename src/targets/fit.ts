import { failure } from '../messages.ts'

const side = 32
const linear = Float64Array.from({ length: 256 }, (_, i) => {
  const x = i / 255
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
})
function srgb(value: number) {
  return Math.round(255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055))
}

// Each destination pixel covers a continuous interval of source texels.
// Exact coverage also preserves pixel art at integer zoom (e.g. 16 -> 32).
function spans(length: number, scale: number) {
  const extent = Math.max(1, length * scale)
  const start = (side - extent) / 2
  const factor = length / extent
  const ranges = []
  for (let i = Math.floor(start); i < side - start; i++) {
    const from = Math.max(0, (i - start) * factor)
    const to = Math.min(length, (i + 1 - start) * factor)
    ranges.push({ i, from, to })
  }
  return { ranges, factor }
}

export function fitIcon(data: Uint8ClampedArray, width: number, height: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || data.length !== width * height * 4)
    throw failure('Неверные размеры иконки.', 'Invalid icon dimensions.')
  let left = width, top = height, right = 0, bottom = 0
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!data[(y * width + x) * 4 + 3]) continue
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + 1)
    bottom = Math.max(bottom, y + 1)
  }
  if (!bottom) throw failure('Иконка полностью прозрачна.', 'The icon is fully transparent.')

  const scale = side / Math.max(right - left, bottom - top)
  const xs = spans(right - left, scale)
  const ys = spans(bottom - top, scale)
  const out = new Uint8Array(side * side * 4)
  let visible = false
  for (const y of ys.ranges) for (const x of xs.ranges) {
    let a = 0, r = 0, g = 0, b = 0
    for (let v = Math.floor(y.from); v < y.to; v++) {
      const row = 4 * ((v + top) * width + left)
      const dy = Math.min(v + 1, y.to) - Math.max(v, y.from)
      for (let u = Math.floor(x.from); u < x.to; u++) {
        const p = row + u * 4
        const weight = (Math.min(u + 1, x.to) - Math.max(u, x.from)) * dy * data[p + 3]!
        a += weight
        r += weight * linear[data[p]!]!
        g += weight * linear[data[p + 1]!]!
        b += weight * linear[data[p + 2]!]!
      }
    }
    const alpha = Math.round(a / (xs.factor * ys.factor))
    if (!alpha) continue
    out.set([srgb(r / a), srgb(g / a), srgb(b / a), alpha], (y.i * side + x.i) * 4)
    visible = true
  }
  if (!visible) throw failure('После уменьшения иконка не видна.', 'No visible pixels remain after resizing.')
  return out
}
