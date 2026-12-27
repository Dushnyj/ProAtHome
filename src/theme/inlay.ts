import type { Material } from './materials.ts'
import type { ThemePreset } from './settings.ts'
import { accent, decor, panel, trim } from './artwork.ts'

type Style = Exclude<ThemePreset, 'standard' | 'moon'>

// Decorations are painted in *native* texels, not as preview overlays. A
// signed distance of 0 covers half a pixel. Integrating the two edges keeps
// fine curves visible at 1x without enlarging or re-encoding the source mask.
const { abs, max, min, hypot, sin, PI } = Math
const cover = (d: number) => min(1, max(0, .5 - d))
const light = (n: number) => max(0, min(255, Math.round(n)))
const turns: Record<Style, number> = { graphite: 12, obsidian: 8, arcana: 12, bastion: 8, elysium: 10 }
const silver = (p: Style) => p === 'elysium' || p === 'obsidian'

// Separate the native specular highlight from the inlay. The artwork only
// runs in non-stretch zones and never changes coverage, text, map or icons.
export function engrave(m: Material, p: Style, out: Uint8Array, ramps: Uint8Array,
  source: Uint8Array, opacity: number) {
  const name = m.path
  const crown = name === 'Frames.Frame_DF_Hor_Large_Center'
  const tile = name === 'Frames.Frame_DF_Hor_Large_Tile'
  const architectural = !silver(p)
  const cap = /^Frames\.Frame_DF_Hor_Large_(Left|Right)$/.test(name)
  const foot = name.startsWith('Windows.Windows_DF_Large_Bg') &&
    (m.file === 'bars' || name.endsWith('_Opaque'))
  const glass = name === 'RadarMap.RadarMap_DF_Highlight'
  const key = /^Button\.Button_DF(_(over|down|click))?$/i.test(name)
  const tab = name === 'tab.Tab_DF_Tab_Selected' || name === 'Button.SubTabButton_selected'
  const machined = architectural && (crown || cap || foot || tile)
  if (!(machined || crown || cap || foot || glass || key || tab)) return
  const pressed = /_down$|_click$/i.test(name)
  const active = tab || /_over$/i.test(name)
  let i = 0

  function tint(role: number, level: number, coverage: number) {
    if (coverage <= 0) return
    const base = (role + light(level)) * 4
    for (let c = 0; c < 3; c++) {
      const old = out[i + c]!
      out[i + c] = Math.round(old + (ramps[base + c]! - old) * coverage)
    }
  }
  function line(distance: number, role: number, level = 128, width = 1, strength = 1) {
    const d = abs(distance)
    const area = cover(d - width / 2) - cover(d + width / 2)
    tint(role, level, area * strength)
  }
  function jewel(u: number, v: number, radius: number) {
    const d = abs(u) + abs(v) * .81 - radius
    tint(panel, 28, cover(d - 1.65))
    tint(decor, 130 - 10 * v, cover(d - .85))
    tint(accent, (abs(u) > abs(v) * .75 ? u < 0 ? 175 : 84 : v > 0 ? 111 : 139) - v * 5, cover(d))
    tint(decor, 235, cover(hypot(u + .7, v + 1.4) - .8))
  }

  function diadem(u: number, y: number) {
    const x = abs(u), v = y - 10.5
    // Keep the title baseline clear. Only the singular 128px center is
    // decorated, never the rail used between the title and either end cap.
    if (x > 53 || y > 19) return
    const wing = (x - 11) / 39
    if (wing > 0 && wing < 1) {
      const fade = sin(PI * wing)
      const curve = 12.2 + 5.3 * sin(PI * wing)
      line(y - curve, trim, 155, .9, .88 * fade)
      if (p === 'elysium') {
        const leaf = abs(x - 25) * .25 + abs(y - 16 + (x - 25) * .16)
        tint(decor, 149, cover(leaf - 1.65))
      }
    }
    if (x > 18) return
    switch (p) {
      case 'obsidian':
        jewel(u, v, 4.15)
        if (x > 8) line(x + abs(y - 13) - 14, trim, 167, 1.05, cover(16 - y) * .9)
        break
      case 'elysium':
        tint(panel, 66, cover(hypot(u, v) - 5.3))
        tint(accent, 155 - u * 12, cover(abs(v) * .55 + x - 3.1))
        line(u, decor, 172, .65, cover(abs(v) - 4))
        if (x > 5) line(y - 16 + (x - 5) * .55, decor, 145, .95, cover(x - 13))
        break
    }
  }

  function corners(x: number, y: number) {
    const u = x - 13, v = y - 13
    if (p === 'obsidian') {
      jewel(u, v, 2.2)
      if (u > 1) line(v + 3.5, trim, 163, .8, cover(u - 10))
    } else if (p === 'elysium') {
      tint(accent, 113 + 9 * v, cover(abs((u - v) * .29) + abs(u + v) * .67 - 1.9))
      line(u + v, decor, 160, .9, cover(abs(u) - 3))
    }
  }

  function ring(x: number, y: number) {
    const u = x - 90, v = y - 90
    const d = hypot(u, v) - 76.5
    if (abs(d) > 5) return
    const angle = Math.atan2(u, -v), f = angle * turns[p] / (2 * PI)
    const a = (f - Math.round(f)) * 2 * PI * 76.5 / turns[p]
    const n = abs(a), specular = 126 - (u + v) * .23
    // Inner bevel, shadow and a narrow outer rim. Avoid hard thresholds
    // between adjacent radii; the game displays these pixels unscaled.
    tint(panel, specular, .82 * cover(abs(d) - 3.25))
    line(d - 3.05, trim, specular + 24, 1.1)
    line(d + 2.9, silver(p) ? decor : trim, specular - 15, .95)
    switch (p) {
      case 'graphite':
        line(d + .5, trim, 115, .95)
        line(a, accent, 152, 1.5, cover(abs(d) - 1.9))
        break
      case 'obsidian':
        line(d, trim, specular, 1.6)
        if (n < 6) jewel(a, d * 1.4, 2.4)
        break
      case 'arcana':
        line(n + abs(d) * 1.5 - 4, decor, specular + 26, 1.3)
        line(d, accent, 155, 1, cover(6 - n))
        break
      case 'bastion':
        line(d, accent, specular - 4, 2.2, cover(5 - n))
        tint(trim, specular - d * 21, cover(hypot(a, d) - 1.95))
        break
      case 'elysium':
        line(d - 1.4 * sin(f * 2 * PI), accent, 120, .87)
        tint(decor, specular + 8, cover(n * .32 + abs(d + a * .25) - 1.8))
        break
    }
  }

  // Three architectural profiles use new silhouettes. Their rails share
  // a six-pixel inset at y=37/38 and meet the original inner client rect.
  // Never extrapolate the source alpha: draw only inside the atlas mask.
  const faceOpacity = source[4 * (Math.floor(m.height / 2) * m.width + Math.floor(m.width / 2)) + 3]!
  function profile(x: number, y: number) {
    const center = crown ? x - 64 : Infinity
    const u = cap ? (name.endsWith('_Right') ? width - x : x) :
      foot ? min(x, width - x) : Infinity
    const lower = foot
    const edge = u - 6, base = lower ? h - y - 7 : y - 15
    const span = abs(center)
    // The title center is fixed width; a moving seam would duplicate the
    // top ornament as a window grows. Never decorate the stretch interval.
    const rise = p === 'graphite' ? 0 : p === 'arcana'
      ? max(0, 10.5 - span * .69, 3.1 - span * .082)
      : max(0, 7 - span * .61, min(2, (24 - span) * .63))
    const across = base + rise
    const hard = p === 'bastion'
    const bevel = hard ? 7 : 4
    let d = min(across, edge)
    if (p === 'graphite') {
      const r = 3.6
      if (edge < r && across < r) d = r - hypot(edge - r, across - r)
    } else d = min(d, (across + edge - bevel) * .707)
    if (lower && d < 16) {
      // The geometric silhouette does not follow the old carved edge.
      // Fade the new face only, including the former corner ornaments.
      const border = cover(d - 2)
      const alpha = source[i + 3]!
      out[i + 3] = Math.round(alpha * border + faceOpacity * (1 - border) * opacity / 100)
    }
    if (d < 0) {
      // A subpixel lip and a short tapered shadow, not a hard alpha cut.
      const shadow = min(1, max(0, 1 + d / 3.6))
      out[i + 3] = min(out[i + 3]!, Math.round(112 * shadow * shadow + 143 * cover(-d)))
      tint(trim, 0, 1)
      line(d, trim, 145)
      return
    }
    const l = lower ? 111 : 155
    if (d < 2.5) {
      tint(panel, 55, 1)
      line(d - .5, trim, l, 1.15)
      if (hard) line(d - 1.55, trim, l * .55)
      if (p === 'arcana') line(d - 2, accent, 110, .8)
    } else if (lower) {
      // The ornate native shoulders extend a few pixels into the
      // surface. Replace the entire shoulder, not just its bright spine.
      if (d < 16) tint(panel, (name.endsWith('Darker') ? 109 : 128) - max(0, 15 - d), 1)
    } else {
      const reflected = hard ? 25 : p === 'graphite' ? 10 : 19
      tint(panel, 117 + reflected * max(0, 1 - abs(y - 17) / 10) + 10 * max(0, (y - 31) / 7), 1)
      if (hard) line(y - 35.5, accent, 94, 1, .84)
      if (p === 'arcana') line(y - 36.5, trim, 119)
      if (p === 'graphite') line(y - 36.5, trim, 97)
    }
    if (p === 'graphite') {
      if (abs(center) < 14) line(across - .5, accent, 157, 1, cover(span - 13))
      if (u < 20 && base < 12) line(base - .5, accent, 155, 1, cover(u - 17) * cover(10 - u))
      return
    }
    if (hard) {
      if (u < 25 && base < 11) {
        line(edge + base - 12, trim, 144, 1, cover(3 - base) * cover(2 - edge))
        line(edge + base - 16, accent, 110, 2, cover(3 - base) * cover(3 - edge))
        const dist = hypot(edge - 5, base - 5)
        tint(panel, 48, cover(dist - 2))
        tint(decor, 140 - 55 * (base - 5), cover(dist - 1.1))
      }
      if (!lower && span < 20 && y <= 18) {
        line(y - 15.5, accent, 123, 1, cover(span - 17))
        const v = y - 13.1
        const shield = max(span - 4.4, -v - 3.9, v + span * .58 - 5.8)
        tint(trim, 125 - v * 9, cover(shield - 1.2))
        tint(accent, 108 - center * 8, cover(shield))
        line(span - .5, decor, 155, 1, cover(shield))
      }
    } else {
      if (u < 27 && base < 16) {
        line(edge + base - 10, accent, 174, 1.2, cover(2 - d))
        line(base - 3.5, accent, 140, .8, cover(u - 23) * cover(13 - u))
        if (d > 2.6) jewel(edge - 5.2, base - 5.4, 1.7)
      }
      if (!lower && span < 45 && y <= 18.5) {
        line(y - 15.5 + max(0, 7.3 - span * .66), accent, 161, .95, cover(span - 31))
        if (span < 7) jewel(center, y - 12, 3.6)
      }
    }
  }

  const width = m.split[2] ?? m.width
  const h = m.split[5] ?? m.height
  const endY = machined ? foot ? h : 38 : glass ? 175 : crown ? 20 : cap ? 38 : h
  for (let y = foot && !machined ? h - 24 : 0; y < endY; y++) for (let x = 0; x < width; x++) {
    i = (y * m.width + x) * 4
    if (!source[i + 3]) continue
    const u = x + .5, v = y + .5
    if (machined) profile(u, v)
    else if (glass) ring(u, v)
    else if (crown) diadem(u - 64, v)
    else if (cap) corners(name.endsWith('_Right') ? width - u : u, v - 7)
    else if (foot) corners(min(u, width - u), h - v)
    else {
      // Only fixed button end caps get a detail. Keep a clean shared
      // center span on both 9-slice and one-axis controls.
      const distance = min(u, width - u)
      if (distance > 10 || pressed) continue
      const d = v - (tab ? 10.5 : 13.5)
      const edge = distance - (tab ? 4.5 : 6.5)
      const strength = active ? .96 : .63
      const pigment = active || p === 'bastion' ? accent : trim
      if (p === 'graphite' || p === 'bastion') {
        line(edge + 1, pigment, 142, p === 'graphite' ? 1 : 2, strength * cover(abs(d) - 4))
      } else if (p === 'obsidian') {
        const depth = min(v - 5, h - 6 - v)
        line(distance - 4 - max(0, 3 - depth), pigment, 145, .8, strength * cover(-depth))
      } else if (p === 'elysium') {
        tint(decor, 140, strength * cover(abs(edge) + abs(d) * .49 - 1.45))
      } else {
        line(edge - 1.5 + abs(d) * .75, pigment, 145, 1.04, strength * cover(abs(d) - 3))
      }
    }
  }
}
