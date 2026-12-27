import { accent, button, decor, panel, trim } from './artwork.ts'
import type { Material } from './materials.ts'
import { cover, shader } from './moon-paint.ts'

const { min, max, abs, hypot } = Math

// Bounds of the visible enamel excluding shadow and power-of-two padding.
function limits(m: Material) {
  const name = m.path
  if (/SubTabButton|_Title/i.test(name)) return [0, 0, 0, 0] as const
  if (/Tab_DF_Tab/i.test(name)) return [1, /_Selected$/i.test(name) ? 1 : 3, 1, 0] as const
  if (/Button36/i.test(name)) return [1, 1, 1, 1] as const
  if (/Calculator_Long/i.test(name)) return [1, 1, 1, 2] as const
  if (/Msn/i.test(name)) return [1, 1, 1, 0] as const
  if (/Calculator/i.test(name)) return [1, 2, 1, 2] as const
  return [2, 2, 2, m.file === 'vitality' || /Large/i.test(name) ? 2 : 1] as const
}

export function moonControls(m: Material, out: Uint8Array, ramps: Uint8Array, source: Uint8Array, opacity: number) {
  const name = m.path
  const tab = /Tab_DF_Tab|SubTabButton/i.test(name)
  const title = /_Title/i.test(name)
  const key = tab || title || /^Button\.Button(36)?_DF/i.test(name) && m.split.length > 0
  const over = /_over$|highlight|_select$/i.test(name)
  const down = /_down$|_click$/i.test(name)
  const disabled = /_disable$/i.test(name)
  const chosen = /_selected$/i.test(name)
  const active = !disabled && (over || chosen || down)
  const [left, top, right, bottom] = limits(m)
  const w = m.split[2] ?? m.width, h = m.split[5] ?? m.height
  const tint = shader(out, ramps)
  const tabBg = /Tab_DF_bg/i.test(name)
  const edit = /EditBox|Dropmenu|ScrollBg|ContextMenuBg/i.test(name)
  const radio = /RadioButton/i.test(name)
  const sign = /CloseBtn|HelpBtn/i.test(name)
  const highlight = /highlight|_select$|ContextBtn|textbackline/i.test(name)
  const small = !m.split.length && /Button\.|_Btn/i.test(name)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 4 * (y * m.width + x), alpha = source[i + 3]!
    if (!alpha) continue
    const light = (source[i]! + 2 * source[i + 1]! + source[i + 2]!) / 4
    if (key) {
      // Only fixed end caps can carry a gem: the middle is tiled.
      const u = min(x - left, w - right - 1 - x), v = y - top, last = h - bottom - top - 1
      const depth = min(v, last - v)
      const radius = title ? 0 : tab ? 2 : 3
      const d = min(u, depth, (u + depth - radius) * .707)
      const sun = v <= last / 2 ? 1 : -1
      const ledge = u < depth ? (x < w / 2 ? 1 : -1) : sun
      const power = disabled ? .54 : 1
      const metal = active ? accent : trim
      const t = (v - Number(down)) / last
      // Reverse the bevel on press, keeping the caption bed dark.
      const l = down ? 64 + t * 38 : 121 - 46 * t + 19 * max(0, 1 - abs(t - .87) * 5)
      tint(i, button, (l + (over ? 14 : chosen ? 7 : 0)) * (disabled ? .68 : 1))
      tint(i, accent, 108, (chosen ? .4 : over ? .16 : 0) * max(0, 1 - t * 1.8))
      tint(i, panel, 51, cover(d - 2.15))
      tint(i, metal, (101 + (down ? -29 : 38) * ledge) * power, cover(abs(d - 1) - .47))
      tint(i, trim, 18, cover(d - .35))
      if (title) continue
      if (tab && chosen && v >= last - 1 && u >= 2) {
        tint(i, button, v === last ? 83 : 89)
        continue
      }
      // A single tab also fits the 49px QuestTree labels. Put its
      // highlight on the upper rim, never in the text's safe area.
      if (tab && !disabled && !down && v === 1 && u >= 2) {
        tint(i, chosen ? decor : trim, chosen ? 138 : 103, Math.max(0, 1 - (u - 2) / 6))
      }
      if (!tab && u < 7 && !disabled && !down) {
        const a = u - 3, b = v - last / 2
        const facet = abs(a) * 1.35 + abs(b) * .83
        tint(i, panel, 36, cover(facet - 3.2))
        tint(i, trim, 121 - b * 18, cover(facet - 2.65))
        tint(i, accent, 120 - b * 27 + (x < w / 2 ? -a : a) * 26, cover(facet - 1.65))
        tint(i, decor, 168, cover(hypot(a, b + .85) - .48))
      }
    } else if (sign) {
      tint(i, disabled ? trim : active ? accent : decor, (down ? 70 : over ? 117 : 99) + light * .38)
    } else if (radio) {
      const r = hypot(x - 5, y - 5)
      tint(i, trim, 117 - (x + y - 10) * 7)
      tint(i, panel, 54, cover(r - 4))
      if (chosen || /_Selected_Disable/i.test(name)) {
        tint(i, accent, disabled ? 55 : 143 - 21 * (y - 5) - 10 * (x - 5), cover(r - 2.65))
      }
    } else if (tabBg) {
      if (y === 22) tint(i, trim, 107)
      else if (alpha >= 69) tint(i, trim, 73 + light * .46)
      else {
        tint(i, panel, 70)
        out[i + 3] = Math.round(alpha * opacity / 100)
      }
    } else if (edit) {
      const d = min(x, w - x - 1, y, h - y - 1)
      if (d === 0) tint(i, trim, y === 0 || x === 0 ? 56 : 98)
      else {
        tint(i, panel, 64 + min(d, 4) * 9)
        out[i + 3] = Math.round(alpha * opacity / 100)
      }
    } else if (highlight) {
      tint(i, accent, 89 + light * .24)
    } else if (small) {
      if (light >= 84) tint(i, active ? accent : decor, (disabled ? .33 : .87) * light + 12)
      else tint(i, button, 43 + light * 1.27 + (down ? -19 : over ? 12 : 0))
    } else {
      tint(i, trim, 55 + light * .8)
    }
  }
}
