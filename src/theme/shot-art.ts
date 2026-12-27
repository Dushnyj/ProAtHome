import { accent, button, decor, panel, slot, trim } from './artwork.ts'
import type { Material } from './materials.ts'
import { shader } from './moon-paint.ts'
import type { ThemePreset } from './settings.ts'

// Only the auto-use chrome belongs to this layer. In particular the 26px
// skill artwork, digits and activation effects are not part of the panel.
export function shotArt(m: Material, out: Uint8Array, ramps: Uint8Array, source: Uint8Array,
  opacity: number, preset: ThemePreset) {
  const ink = shader(out, ramps)
  const badge = m.path.includes('.header_')
  const well = m.path.includes('.shotbg_')
  const frame = m.path.endsWith('AutoShot_Panel')
  const side = badge ? 16 : 28
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    const i = 4 * (y * m.width + x), alpha = source[i + 3]!
    if (!alpha) continue
    const l = (source[i]! + 2 * source[i + 1]! + source[i + 2]!) / 4
    const dx = Math.min(x, side - 1 - x), dy = Math.min(y, side - 1 - y)
    const depth = Math.min(dx, dy), lit = y <= 1 || x <= 1
    if (frame || well && depth < 2) {
      // The occupied slot has a transparent core, and a one-pixel bevel
      // over the dark well. Do not double the shadow above the icon.
      if (depth !== 1) ink(i, panel, 51)
      else {
        const corner = Math.max(0, 5 - dx - dy)
        const level = (lit ? 116 : 71) + corner * 8 + (frame ? 13 : 0)
        ink(i, trim, level)
        if (corner > 2 && preset !== 'graphite') ink(i, accent, 136, .72)
      }
    } else if (well) {
      // Both pet and weapon sheets have the original engraved charge.
      // Keep that silhouette intact rather than drawing a generic icon.
      ink(i, slot, 79 + l * .72)
      ink(i, trim, 65 + l * .54, Math.min(1, l / 118))
      out[i + 3] = Math.round(alpha * opacity / 100)
    } else if (badge) {
      if (depth === 0) ink(i, panel, 29)
      else if (depth === 1) ink(i, trim, lit ? 141 : 82)
      else {
        ink(i, button, 76 + Math.abs(y - 10) * 6)
        // The sword guard and horse silhouette are antialiased against
        // a native vertical gradient; subtract the local bed, not a cutoff.
        const bed = Math.max(22, 88 - (y - 2) * 7)
        const glyph = Math.min(1, Math.max(0, (l - bed) / 134))
        ink(i, decor, 73 + l * .46, glyph)
        if (preset !== 'graphite') ink(i, accent, 141, glyph * .22)
      }
    } else ink(i, decor, 69 + l * .48)
  }
}
