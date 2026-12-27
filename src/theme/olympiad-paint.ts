import type { Material } from './materials.ts'
import type { ThemePreset } from './settings.ts'
import { accent, button, decor, panel, trim } from './artwork.ts'
import { cover, shader } from './moon-paint.ts'

// Atlas coordinates are not window dimensions. The second row of controls
// and the 64px gradient sit beside the window, not inside the title rail.
export const arenas = {
  path: 'olympiadArenaListWnd_I9', width: 566, height: 384, line: 558, end: 356,
  normal: [637, 1], hover: [897, 1], pressed: [767, 1], close: [700, 66],
} as const
export const results = {
  path: 'olympiadResultWnd_I7', width: 628, height: 278, line: 620, end: 248,
  normal: [699, 1], hover: [829, 1], pressed: [633, 68], close: [957, 33],
} as const

const { abs, hypot, min, max, round } = Math

export function olympiadPaint(m: Material, out: Uint8Array, ramps: Uint8Array, source: Uint8Array,
  active: readonly boolean[], preset: ThemePreset, opacity: number) {
  const shape = m.path === arenas.path ? arenas : results
  const { width, height, line, end } = shape
  const custom = preset !== 'standard'
  const center = width / 2
  const ink = shader(out, ramps)
  function tint(i: number, role: number, tone: number, mix = 1) {
    if (active[role >> 8]) ink(i, role, tone, mix)
  }

  // FullTheme describes two independent DXT3 atlases; keep their padding,
  // coverage and toolbar silhouettes. No Flash, glyphs or model data here.
  const limit = shape === arenas ? 1024 : 1028
  for (let y = 0; y < height; y++) {
    const rowEnd = y < 96 ? limit : width
    for (let x = 0; x < rowEnd; x++) {
      const i = (y * m.width + x) * 4
      const a = source[i + 3]!
      if (!a) continue
      const l = (source[i]! * 54 + source[i + 1]! * 183 + source[i + 2]! * 19) / 256
      if (x >= width) {
        const [cx, cy] = shape.close
        if (x >= cx && x < cx + 14 && y >= cy && y < cy + 16) {
          tint(i, decor, 38 + l * .72)
          continue
        }
        // Result sorting arrows retain their native light/dark direction.
        if (shape === results && x >= 956 && y >= 17 && y < 33) continue
        const stripe = x < width + 65 && y < 65
        if (stripe) tint(i, accent, 24 + l * .61)
        else if (l > 105) tint(i, l > 177 ? decor : trim, 11 + l * .87)
        else {
          const [hx, hy] = shape.hover, [px, py] = shape.pressed
          const over = x >= hx && x < hx + 124 && y >= hy && y < hy + 25
          const down = x >= px && x < px + 124 && y >= py && y < py + 25
          tint(i, over ? accent : button, over ? 53 + l * .78 : (down ? 38 : 69) + l * .92)
        }
        continue
      }
      // The title ends at scanline 37. The active area, rail and bottom
      // border are independent masks, including at zero panel opacity.
      const rail = x < 8 || x >= line - 2
      if (y >= 38 && y < height - 11 && !rail) {
        const inside = x >= 14 && x < line - 6 && y < end - 21 &&
          !(shape === results && y >= 96 && y < 103)
        const edge = max(0, 9 - min(x - 8, line - 3 - x))
        tint(i, panel, (inside ? 99 : 119) - edge * 1.8 + (l - 30) * .68)
        out[i + 3] = round(a * opacity / 100)
        continue
      }
      if (y >= 48 && y < end && rail && custom) {
        // Keep the entire 4px BC block two-tone. Using the source's varying
        // brightness here produces broken highlights in adjacent blocks.
        const lead = x === 7 || x === line
        const glint = max(0, 1 - min(y - 48, end - 1 - y) / 32)
        tint(i, lead ? trim : panel, lead ? 118 + 28 * glint * glint : 67)
        continue
      }
      const top = y <= 37
      const crest = top && abs(x - center) < 60 && y < 20
      const dark = l <= 75
      if (top && !rail && dark && y >= 10) tint(i, panel, 56 + l * 1.35)
      else tint(i, crest && l > 118 ? decor : trim, l * .86)
      if (!custom) continue
      if (top && !rail && y === 35) tint(i, accent, 95, .6)
      if (!crest || preset === 'graphite') continue
      const u = x + .5 - center, v = y + .5 - 10
      const d = hypot(u, v)
      if (preset === 'moon') {
        tint(i, panel, 45, cover(d - 6.4))
        tint(i, trim, 157, cover(abs(d - 5.85) - .55))
        tint(i, accent, 163, min(cover(d - 4.7), cover(4.5 - hypot(u - 2.9, v + 1.7))))
      } else {
        const stone = abs(u) * (preset === 'elysium' ? 1.5 : .85) + abs(v)
        tint(i, panel, 43, cover(stone - 7))
        tint(i, decor, 145, cover(stone - 5.9))
        tint(i, accent, (u > 0 ? 108 : 161) - v * 8, cover(stone - 4.5))
        if (preset === 'bastion' || preset === 'arcana') {
          const mark = abs(abs(u) + v * .75 - 13)
          tint(i, accent, 151, cover(mark - .91) * cover(abs(v) - 3.8))
        }
      }
    }
  }
}
