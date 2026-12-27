import { fittedSize, gap, glyphWidth, inset, textWidth, type Settings } from './settings.ts'

export type RGB = readonly [number, number, number]
export function rgb(hex: string): RGB {
  const packed = Number.parseInt(hex.slice(1), 16)
  return [packed >> 16, (packed >> 8) & 255, packed & 255]
}
export function pixel(rgba: Uint8Array, i: number, color: RGB, alpha = 255) {
  if (alpha < 0.5) return
  rgba[i] = color[0]
  rgba[i + 1] = color[1]
  rgba[i + 2] = color[2]
  rgba[i + 3] = Math.round(alpha)
}

// Seven rows per character; five columns except for the narrow digit 1 (three).
const glyphs: Record<string, readonly number[]> = {
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [2, 6, 2, 2, 2, 2, 7],
  '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [30, 1, 1, 14, 1, 1, 30],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 16, 30, 1, 1, 30],
  '6': [14, 16, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
  '%': [24, 25, 2, 4, 8, 19, 3],
}

export function writeLabel(rgba: Uint8Array, s: Settings, elapsed: number) {
  const value = s.numbers === 'remaining' ? 100 - elapsed : elapsed
  const label = value + (s.percent ? '%' : '')
  const height = fittedSize(s)
  const width = textWidth(label, height)
  const first = inset(s) + Number(s.stroke)
  const end = 32 - first - Number(s.shadow)
  const cx = s.position === 'center'
  let x = cx ? Math.floor((first + end - width) / 2) : s.position.endsWith('left') ? first : end - width
  const y = cx ? Math.floor((first + end - height) / 2) : s.position.startsWith('top') ? first : end - height
  const dots: number[] = []
  for (const ch of label) {
    const glyph = glyphs[ch]!
    const cols = glyphWidth(ch, 7), size = glyphWidth(ch, height)
    for (let dy = 0; dy < height; dy++) {
      const row = glyph[Math.floor((dy + 0.5) * 7 / height)]!
      for (let dx = 0; dx < size; dx++) {
        const col = Math.floor((dx + 0.5) * cols / size)
        if (row & (1 << (cols - col - 1))) dots.push(((y + dy) * 32 + x + dx) * 4)
      }
    }
    x += size + gap(height)
  }
  if (s.shadow) {
    const offset = (32 + 1) * 4 * (s.stroke ? 2 : 1)
    for (const i of dots) pixel(rgba, i + offset, [0, 0, 0], 204)
  }
  if (s.stroke) {
    const color = rgb(s.strokeColor)
    for (const i of dots) for (const delta of [-132, -128, -124, -4, 4, 124, 128, 132]) {
      pixel(rgba, i + delta, color)
    }
  }
  const color = rgb(s.textColor)
  for (const i of dots) pixel(rgba, i, color)
}
