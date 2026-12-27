import { decodeApng, type PngDataArray } from 'fast-png'

type Color = { r: number; g: number; b: number }
const rgb = (p: PngDataArray, i: number) => p[i]! << 16 | p[i + 1]! << 8 | p[i + 2]!
const distance = (a: Color, b: Color) =>
  2 * (a.r - b.r) ** 2 + 3 * (a.g - b.g) ** 2 + 1.65 * (a.b - b.b) ** 2

// One palette for the entire cycle. Weighted farthest-point seeding keeps
// the small bright accents distinct from the much larger static background.
function quantize(counts: Map<number, number>) {
  const colors = Array.from(counts, ([value, count]) => ({
    value, weight: count ** .72, r: value >> 16, g: value >> 8 & 255, b: value & 255,
    nearest: Infinity, index: 0,
  })).sort((a, b) => b.weight - a.weight)
  const palette: Color[] = []
  let seed = colors[0]!
  while (palette.length < 256) {
    const next = { r: seed.r, g: seed.g, b: seed.b }
    palette.push(next)
    let score = 0
    for (const c of colors) {
      const d = distance(c, next)
      if (d < c.nearest) { c.nearest = d; c.index = palette.length - 1 }
      if (c.nearest * c.weight > score) { score = c.nearest * c.weight; seed = c }
    }
    if (!score) break
  }
  // Refine gradients without shifting the ten strongest swatches.
  for (let pass = 0; colors.length > 256 && pass < 6; pass++) {
    const sums = palette.map(() => ({ r: 0, g: 0, b: 0, w: 0 }))
    for (const c of colors) {
      const s = sums[c.index]!
      s.r += c.r * c.weight; s.g += c.g * c.weight; s.b += c.b * c.weight; s.w += c.weight
    }
    for (let i = 10; i < palette.length; i++) {
      const { r, g, b, w } = sums[i]!
      if (w) palette[i] = { r: Math.round(r / w), g: Math.round(g / w), b: Math.round(b / w) }
    }
    for (const c of colors) {
      c.nearest = distance(c, palette[c.index]!)
      for (let i = 0; i < palette.length && c.nearest; i++) {
        const d = distance(c, palette[i]!)
        if (d < c.nearest) { c.nearest = d; c.index = i }
      }
    }
  }
  const bytes = Buffer.alloc(256 * 3)
  for (const [i, { r, g, b }] of palette.entries()) bytes.set([r, g, b], 3 * i)
  const indices = new Map(colors.map(c => [c.value, c.index]))
  return { bytes, indices }
}

// GIF LZW codes are packed least-significant bit first. The decoder learns
// a new dictionary entry one code later than the encoder.
function imageData(pixels: Uint8Array) {
  const clear = 256, stop = 257
  const dictionary = new Map<number, number>()
  const stream: number[] = []
  let next = 258, width = 9, bits = 0, buffer = 0
  function emit(code: number) {
    buffer |= code << bits
    bits += width
    while (bits >= 8) { stream.push(buffer & 255); buffer >>>= 8; bits -= 8 }
    if (next === 1 << width && width < 12) width++
  }
  emit(clear)
  let prefix = pixels[0]!
  for (let i = 1; i < pixels.length; i++) {
    const ch = pixels[i]!, key = prefix << 8 | ch
    const code = dictionary.get(key)
    if (code !== undefined) { prefix = code; continue }
    emit(prefix)
    if (next < 4096) dictionary.set(key, next++)
    else {
      emit(clear)
      dictionary.clear()
      width = 9
      next = 258
    }
    prefix = ch
  }
  emit(prefix)
  emit(stop)
  if (bits) stream.push(buffer)
  const blocks = [8] // 8-bit palette; compressed data follows in 255-byte sub-blocks
  for (let i = 0; i < stream.length; i += 255) {
    const block = stream.slice(i, i + 255)
    blocks.push(block.length, ...block)
  }
  blocks.push(0)
  return Buffer.from(blocks)
}

const word = (n: number) => [n & 255, n >>> 8]

/** Compatibility copy for small, opaque proof strips. APNG remains the lossless reference. */
export function encodeGif(apng: Uint8Array): Uint8Array {
  const { width, height, depth, channels, frames } = decodeApng(apng, { checkCrc: true })
  if (!width || !height || width > 65535 || height > 65535 || !frames.length || depth !== 8 || channels !== 4)
    throw Error('Expected RGBA8 APNG frames within GIF bounds')
  const counts = new Map<number, number>()
  for (const { data } of frames) {
    if (data.length !== width * height * 4) throw Error('Expected full canvas frames')
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] !== 255) throw Error('GIF proofs require an opaque background')
      const key = rgb(data, i)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  const { bytes, indices } = quantize(counts)
  const size = [...word(width), ...word(height)]
  const parts = [Buffer.from('GIF89a'), Buffer.from([...size, 0xf7, 0, 0]), bytes,
    Buffer.of(0x21, 0xff, 11), Buffer.from('NETSCAPE2.0'), Buffer.of(3, 1, 0, 0, 0)]
  const pixels = new Uint8Array(width * height)
  let elapsed = 0, written = 0
  for (const { data, delayNumber, delayDenominator } of frames) {
    // Round timestamps, not individual frame durations, to avoid drift.
    elapsed += 100 * delayNumber / (delayDenominator || 100)
    const delay = Math.round(elapsed) - written
    if (delay < 1 || delay > 65535) throw RangeError('Frame delay outside GIF bounds')
    written += delay
    for (let i = 0; i < pixels.length; i++) pixels[i] = indices.get(rgb(data, i * 4))!
    parts.push(Buffer.from([0x21, 0xf9, 4, 4, ...word(delay), 0, 0,
      0x2c, 0, 0, 0, 0, ...size, 0]), imageData(pixels))
  }
  parts.push(Buffer.of(0x3b))
  return Buffer.concat(parts)
}
