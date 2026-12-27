import { unzlibSync } from 'fflate'
import { decode } from 'utx-engine/native'
import { failure } from '../messages.ts'
import { brush, clear, retain, panel, trim, accent, decor, button, slot } from './artwork.ts'
import { shader } from './moon-paint.ts'
import { olympiadPaint } from './olympiad-paint.ts'
import { shotArt } from './shot-art.ts'
import { moonControls } from './moon-controls.ts'
import { moonRadar } from './moon-radar.ts'
import { moonSlots } from './moon-slots.ts'
import { moonFrame } from './moon-frame.ts'
import { engrave } from './inlay.ts'
import stock from './stock.json' with { type: 'json' }
import { finishes, themeFiles, type Finish, type ThemeFile } from './catalog.ts'
import { themeGroups, standardTheme, type ColorKey, type OpacityKey, type ThemePreset, type ThemeGroup, type ThemeSettings } from './settings.ts'

export type { ThemeFile } from './catalog.ts'
export interface Material {
  readonly file: ThemeFile
  readonly path: string
  readonly width: number
  readonly height: number
  readonly format: 'RGBA8' | 'DXT1' | 'DXT3' | 'DXT5'
  readonly group: ThemeGroup
  readonly finish: Finish | undefined
  readonly opacityKey: OpacityKey | undefined
  readonly split: readonly number[]
  readonly offset: number
  readonly length: number
  readonly mips?: readonly { offset: number; length: number }[]
}

// One owner per physical texture. The planner, the renderer and the editor
// all consult this mapping. Decals, title caps and status glyphs never fade.
function surface(group: ThemeGroup, path: string, finish?: Finish): OpacityKey | undefined {
  switch (group) {
    case 'exchange':
    case 'special':
      if (finish === 'track') return 'tracks'
      if (finish === 'socket') return 'slot'
      if (finish === 'serverPanel' && !path.endsWith('WE_TopImg')) return 'panel'
      break
    case 'community':
      if (finish === 'serverPanel') return 'panel'
      break
    case 'olympiad': return 'panel'
    case 'windows':
      if (path.startsWith('ChatWnd.')) return 'chat'
      if (path.endsWith('_TooltipBG') || path.startsWith('ToolTip.')) return 'tips'
      if (finish === 'parchment') return 'panel'
      if (/^(Windows|GroupBox)\./.test(path)) return 'panel'
      break
    case 'hud':
      if (/^(Gauges|StatusWnd)\.Gauge_/i.test(path)) return 'tracks'
      if (path.startsWith('Windows.')) return 'hud'
      break
    case 'shortcuts':
      if (/^ItemWindow\.|\.shotbg_/i.test(path)) return 'cells'
      if (/^Windows\.|GroupBox/i.test(path)) return 'shortcuts'
      break
    case 'inventory':
      if (/SlotBox/i.test(path) || finish === 'socket' || finish === 'reward') return 'slot'
      break
    case 'radar':
      if (/_(Highlight|EmptyBg|GroupBox|FlightStateBg|Altitude_Bg|OptionBg)$/i.test(path)) return 'radar'
      break
  }
  return undefined
}

export const materials: readonly Material[] = Object.freeze(stock.layers.map(layer => {
  const { format } = layer
  const file = themeFiles.find(k => k === layer.file)
  const finish = finishes.find(k => k === layer.finish)
  const group = themeGroups.find(g => g === layer.group)
  if (!file || !group || (layer.finish && !finish) ||
      (format !== 'RGBA8' && format !== 'DXT1' && format !== 'DXT3' && format !== 'DXT5')) {
    throw failure('Неверный профиль окон.', 'Invalid window texture profile.')
  }
  const opacityKey = surface(group, layer.path, finish)
  return Object.freeze({ ...layer, file, format, group, finish, opacityKey, split: Object.freeze(layer.split) })
}))
let payload: Uint8Array | undefined
const cache = new Map<Material, Uint8Array>()

export function native(m: Material, level = 0) {
  if (!payload) {
    const buffer = atob(stock.data)
    const packed = new Uint8Array(buffer.length)
    for (let i = 0; i < buffer.length; i++) packed[i] = buffer.charCodeAt(i)
    const bytes = unzlibSync(packed)
    const last = materials.at(-1)!
    const end = last.mips?.at(-1) ?? last
    if (bytes.length !== end.offset + end.length) {
      throw failure('Повреждены эталоны окон.', 'Invalid window reference data.')
    }
    payload = bytes
  }
  const part = level === 0 ? m : m.mips?.[level - 1]
  if (!part) throw RangeError('Missing reference level: ' + m.path + ':' + level)
  return payload.slice(part.offset, part.offset + part.length)
}

// Borrowed immutable-by-contract reference. Paint always uses a fresh buffer for edits.
export function stockPixels(m: Material) {
  let image = cache.get(m)
  if (!image) {
    image = decode(m.format, m.width, m.height, native(m)).rgba
    cache.set(m, image)
  }
  return image
}

type Palette = Record<ColorKey, string>
const colors = (panel: string, trim: string, accent: string, decor: string, button: string, slot: string): Palette =>
  ({ panel, trim, accent, decor, button, slot })
const palettes: Record<ThemePreset, Palette> = {
  standard: colors('#2A2923', '#A99A83', '#E9C990', '#DBCFB6', '#40392C', '#141313'),
  moon: colors('#151724', '#969AB9', '#AE83FB', '#E2E8FF', '#373550', '#10111F'),
  graphite: colors('#191C20', '#78848F', '#8DBBD6', '#D3DFE8', '#343E48', '#0E1318'),
  obsidian: colors('#191517', '#C89350', '#F26D42', '#FFE6A5', '#48332A', '#140F11'),
  arcana: colors('#0E1D2E', '#3C89AD', '#28D3F9', '#B9FFFF', '#1D4962', '#0A1426'),
  bastion: colors('#211A1E', '#8F98A0', '#E74F47', '#E9CC96', '#602D30', '#181013'),
  elysium: colors('#112521', '#8DAB83', '#5EE4A4', '#FFECB1', '#295347', '#0B1C17'),
}


function mix(a: string, b: string, weight: number) {
  const component = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  return '#' + [1, 3, 5].map(i => Math.round((1 - weight) * component(a, i) +
    weight * component(b, i)).toString(16).padStart(2, '0')).join('').toUpperCase()
}

export function palette(t: ThemeSettings): Palette {
  const c = t.styles[t.preset].colors
  const p = { ...palettes[t.preset] }
  for (const key of Object.keys(p) as ColorKey[]) if (c[key]) p[key] = c[key]
  // Linked surfaces inherit the new hue until explicitly detached.
  if (!c.button && (c.panel || c.trim)) p.button = mix(p.panel, p.trim, .23)
  if (!c.slot && c.panel) p.slot = mix(p.panel, '#000000', .34)
  return p
}

interface MapData { preset: ThemePreset; ink: Uint16Array }
const stencils = new Map<Material, MapData>()

function stencil(m: Material, base: Uint8Array, preset: ThemePreset) {
  const found = stencils.get(m)
  if (found?.preset === preset) return found.ink
  const brushAt = brush(m, preset)
  const ink = new Uint16Array(m.width * m.height)
  let i = 0
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++, i++) {
    const at = i * 4
    if (!base[at + 3]) continue
    const luma = (base[at]! * 54 + base[at + 1]! * 183 + base[at + 2]! * 19) >> 8
    ink[i] = brushAt(x, y, luma, base[at + 3]!)
  }
  // One stencil per texture even when the user cycles through all presets.
  stencils.set(m, { preset, ink })
  return ink
}

// A single LUT across the active scene. Lighten in linear sRGB and retain
// texture contrast on dark paint; never re-tint an already colored image.
const linear = Array.from({ length: 256 }, (_, k) => k <= 10 ? k / 3294.6 : ((k / 255 + .055) / 1.055) ** 2.4)
const srgb = (n: number) => Math.round(255 * (n <= .0031308 ? n * 12.92 : 1.055 * n ** (1 / 2.4) - .055))
const ramps = new Uint8Array(6 * 256 * 4)
const current = new Map<number, string>()

function ramp(channel: number, color: string) {
  if (current.get(channel) === color) return
  const hex = parseInt(color.slice(1), 16)
  for (let c = 0; c < 3; c++) {
    const base = linear[(hex >> (16 - 8 * c)) & 255]!
    for (let level = 0; level < 256; level++) {
      const t = (level - 128) / 127
      const value = t < 0 ? base * (level / 128) ** 2 : base + (1 - base) * t * t
      ramps[(channel + level) * 4 + c] = srgb(value)
    }
  }
  current.set(channel, color)
}

export function paint(m: Material, t: ThemeSettings): Uint8Array {
  const pixels = stockPixels(m)
  if (!t.groups[m.group] || standardTheme(t)) return pixels
  const { colors: edits, opacity } = t.styles[t.preset]
  const p = palette(t)
  const all = t.preset !== 'standard'
  const controls = [panel, trim, accent, decor, button, slot]
  const keys = ['panel', 'trim', 'accent', 'decor', 'button', 'slot'] as const
  const active = controls.map((channel, i) => {
    const key = keys[i]!
    const linked = key === 'button' && (edits.panel || edits.trim) || key === 'slot' && edits.panel
    if (!all && !edits[key] && !linked) return false
    ramp(channel, p[key])
    return true
  })
  // Never fade text-bearing controls or frame details with the surface.
  const background = m.opacityKey ? opacity[m.opacityKey] : 100
  const out = pixels.slice()
  if (m.finish === 'atlas') {
    olympiadPaint(m, out, ramps, pixels, active, t.preset, background)
    return out
  }
  // These masters replace the whole native surface. Don't stencil and
  // recolor a half-megabyte slot atlas only to overwrite it immediately.
  if (t.preset === 'moon') {
    if (m.group === 'windows' && moonFrame(m, out, ramps, pixels, background)) return out
    if ((m.group === 'inventory' || m.group === 'shortcuts') && moonSlots(m, out, ramps, pixels, background)) return out
  }
  if (t.preset !== 'standard' && m.file === 'vitality' && m.path.startsWith('AutoShotItemWnd.')) {
    shotArt(m, out, ramps, pixels, background, t.preset)
    return out
  }
  // Both market buttons are 29-frame gradients. Switching pigments at a
  // hard luminance threshold cuts bands into the moving highlight. Fade
  // continuously from the enamel to the accent on every original frame.
  if (m.finish === 'ribbon' && /^WorldExchangeWnd\.WE_BTN(Enchant|BlueGreen)_/.test(m.path)) {
    const tint = shader(out, ramps)
    const muted = m.path.endsWith('_Disable')
    for (let y = 0; y < 34; y++) for (let x = 0; x < 160; x++) {
      const i = (y * m.width + x) * 4
      if (!pixels[i + 3]) continue
      const l = (pixels[i]! * 54 + pixels[i + 1]! * 183 + pixels[i + 2]! * 19) / 256
      const rim = x < 2 || x > 157 || y < 2 || y > 31
      if (rim) {
        if (active[trim >> 8]) tint(i, trim, 18 + .59 * l)
        continue
      }
      if (active[button >> 8]) tint(i, button, (muted ? 36 : 52) + l * .50)
      const t = Math.min(1, Math.max(0, (l - 37) / 182))
      if (active[accent >> 8] && !muted) tint(i, accent, 52 + .46 * l, .88 * t * t * (3 - 2 * t))
    }
    return out
  }
  const stencilMap = stencil(m, pixels, t.preset)
  // Colour-coded actions still carry information. Retain the source's
  // chroma in their interior without tinting rails, labels or alpha.
  const coded = m.finish === 'ranking' || (m.finish === 'ribbon' &&
    /^(Color\.|Achiv\.(Done|Reset|Go)|NewButton\.HtmlWnd|.*(Blue|Green|Red|Pink|Purple|Gold|Enchant))/i.test(m.path))
  // Weight is a warning, not decoration. Even a manual accent must leave
  // the five amber-to-red states legible and the two cap joins seamless.
  const preserve = m.finish === 'weight' ? .70 : !coded || edits.button ? 0 : m.finish === 'ranking' ? .53 : .36
  for (let i = 0, at = 0; i < stencilMap.length; i++, at += 4) {
    const a = pixels[at + 3]!
    if (!a) continue
    const tone = stencilMap[i]!, role = tone & 0xff00
    if (tone === retain) {
      // The glass can be faded, but it never becomes a tinted map tile.
      out[at + 3] = Math.round(a * background / 100)
      continue
    }
    if (tone === clear) {
      out[at + 3] = 0
      continue
    }
    if (active[role >> 8]) {
      const index = tone * 4
      out[at] = ramps[index]!
      out[at + 1] = ramps[index + 1]!
      out[at + 2] = ramps[index + 2]!
      if (preserve && (role === button || m.finish === 'weight')) {
        for (let c = 0; c < 3; c++) out[at + c] = Math.round(out[at + c]! * (1 - preserve) + pixels[at + c]! * preserve)
      }
    }
    if (background !== 100 && (role === panel || role === slot)) out[at + 3] = Math.round(a * background / 100)
  }
  if (m.finish) return out
  if (t.preset === 'moon') {
    if (m.group === 'controls' && m.file !== 'chat' && !m.path.startsWith('ChatWnd.')) moonControls(m, out, ramps, pixels, background)
    if (m.group === 'radar') moonRadar(m, out, ramps, pixels, background)
  } else if (t.preset !== 'standard') engrave(m, t.preset, out, ramps, pixels, background)
  return out
}
