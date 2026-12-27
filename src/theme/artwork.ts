import type { Material } from './materials.ts'
import type { ThemePreset } from './settings.ts'

// 8 bits of relief + one material index. Keep the client's coverage channel
// separate from pigment. In particular a dark shadow is not a missing pixel.
export const panel = 0, trim = 256, accent = 512, decor = 768, button = 1024, slot = 1280
export const clear = 0xfffe, retain = 0xffff
// A pigment index beyond the six ramps: leave both colour and coverage intact.
const original = 0xfffd
type Brush = (x: number, y: number, luma: number, alpha: number) => number
function ink(channel: number, level = 128) {
  return channel + Math.max(0, Math.min(255, Math.round(level)))
}

// Keep the bevel's luminance order. Previously a brightness threshold
// switched between arbitrary paint colors and cut holes in narrow fillets.
function metal(light: number, key = trim) {
  return ink(key, light < 148 ? light * 128 / 148 : 128 + (light - 148) * .96)
}
function glyph(l: number, highlighted = false) {
  return l < 74 ? ink(button, l * 2.2) : metal(l, highlighted ? accent : decor)
}
function windowFace(m: Material, p: ThemePreset): Brush {
  const { width, height, path } = m
  const ornate = width === 128 && (m.file === 'bars' || path.endsWith('_Opaque'))
  const dark = /Darker|Opaque/.test(path)
  if (ornate) return (x, y, l, a) => {
    const u = Math.min(x, width - x - 1), v = height - y - 1
    // At a join use the same depth on both halves; never stretch a
    // painted corner across the flat middle strip of a nine-slice panel.
    const edge = u < 8 || v < 8 || u < 13 && (y < 10 || v < 17)
    if (edge && (u <= 6 || v <= 6 || l >= 53 || a < 168)) {
      if (p === 'graphite' && l > 0) return ink(trim, 24 + l * .59)
      return metal(l)
    }
    const falloff = Math.max(0, 20 - y) * 1.15 + Math.max(0, 19 - v) * 1.3
    return ink(panel, (dark ? 109 : 128) - falloff)
  }
  if (width === 128) return (x, y, l) => {
    const d = Math.min(x, width - 1 - x, height - 1 - y)
    return d < 5 || l > 63 ? metal(l) : ink(panel, 128 - Math.max(0, 20 - y) * 1.35)
  }
  const small = /_Small(_Vertical)?_Bg/.test(path)
  return (_x, _y, l, a) => {
    if (l > 72) return metal(l)
    if (a < 55 && l < 8) return ink(trim, 0)
    return ink(small ? slot : panel, (dark ? 85 : 103) + l * .74)
  }
}

// The frame is one assembly of 32 + tile + 128 + tile + 32. The tile
// samples here come from the reference rail; its edges must match the end
// pieces and crown even on odd-sized windows. No motif on stretched strips.
const railLight = [0, 0, 189, 49, 50, 19, 19, 49, 58, 57, 54, 52, 49, 48, 46, 45, 43, 42, 26, 26, 28, 28, 30, 32, 35, 37, 41, 45, 53, 41]
function frame(m: Material, p: ThemePreset): Brush {
  if (!m.path.includes('DF_Hor_Large_')) return (_x, _y, l) =>
    l >= 76 ? metal(l) : ink(panel, 80 + l * 1.31)
  const center = m.path.endsWith('_Center'), tile = m.path.endsWith('_Tile')
  const right = m.path.endsWith('_Right')
  const cold = p === 'graphite'
  return (x, y, luminance, alpha) => {
    const end = right ? m.width - 1 - x : x
    const dist = center ? Math.min(x, 127 - x) : tile ? 100 : end
    const joint = tile || (center ? dist < 6 : end > 27)
    const l = joint ? railLight[y - 8] ?? luminance : luminance
    if (l < 8 && alpha < 191) return metal(0)
    if (l > 78 || y <= 10 || !joint && (center ? y < 16 : end < 10)) {
      const key = center && !joint && y < 16 && l > 139 && p !== 'graphite' ? decor : trim
      return cold ? ink(trim, l * .68) : metal(l, key)
    }
    if (p === 'graphite') return ink(panel, 117 + .43 * l)
    if (p === 'bastion' && y === 36 && (center || dist > 10)) return ink(accent, 92)
    if (p === 'obsidian' && y === 37 && (center || dist > 10)) return ink(trim, 80)
    if (p === 'arcana' && y === 37 && (center || dist > 10)) return ink(accent, 77)
    return ink(panel, 75 + l * 1.55)
  }
}

function radar(m: Material, p: ThemePreset): Brush {
  const { path } = m
  if (path.endsWith('_Highlight')) return (x, y, l, a) => {
    // Measured sweep of the glass, not the midpoint of the 256² atlas.
    const r = Math.hypot(x + .5 - 90, y + .5 - 90)
    if (r < 69 && a < 155) return retain
    if (a < 90 || l < 20) return metal(l)
    if (r > 79 || r < 73) return metal(l, r > 79 ? decor : trim)
    return ink(p === 'graphite' ? trim : panel, 51 + l * .58)
  }
  if (path.endsWith('_Ring')) return (x, y, l) =>
    metal(l, m.width > 128 && y < 26 && Math.abs(x - 90) < 14 ? decor : trim)
  if (path.endsWith('_DF_Bg')) return (_x, _y, l) => metal(l)
  if (/Btn/i.test(path)) return (_x, _y, l) => glyph(l, /Over/i.test(path))
  return (_x, _y, l) => l < 69 ? ink(panel, 49 + l * 1.7) : metal(l)
}

function control(m: Material, p: ThemePreset): Brush {
  const { path } = m
  const over = /_Over$|_Highlight|_select$/i.test(path)
  const down = /_Down$|_Click$/i.test(path)
  const disabled = /disable/i.test(path)
  const selected = /_Selected$/i.test(path)
  const active = selected || over
  const tab = /Tab_DF_Tab|SubTabButton/i.test(path)
  const caps = /^Button\.Button(36)?_DF($|_(Calculator|Msn|Large|Small|Click|Disable|Down|Over))/i.test(path)
  if (!m.split.length && !tab) return (_x, _y, l) => glyph(l, active)
  const sharp = p === 'graphite', state = disabled ? -35 : down ? -26 : over ? 13 : selected ? 7 : 0
  const end = m.split[2] ?? m.width
  const top = tab ? selected ? 2 : 4 : m.file === 'vitality' ? 2 : 3
  return (x, y, l, a) => {
    const d = Math.min(x, end - x - 1)
    if (a < 75 && l < 25) return metal(0)
    if (tab && selected && y === top) return ink(accent, 145)
    if (l >= (tab ? 111 : 85) || caps && d < 3 && a > 130) {
      return metal(disabled ? l * .47 : l, active ? accent : trim)
    }
    if (caps || tab) {
      if (caps && y === top && a > 195) return ink(active ? accent : trim, disabled ? 55 : 126)
      const depth = sharp ? 116 + .31 * l : 68 + Math.min(l, 74) * 1.31
      return ink(button, depth + state)
    }
    return l > 68 ? metal(l, active ? accent : trim) : ink(button, 45 + l * 1.53 + state)
  }
}

// ChatWnd uses four fixed-width plates, not an ordinary nine-slice
// window. The stretched body only carries vertical edges. The bottom
// strip is shared between the tab sockets and the input line.
function chatBrush(m: Material, p: ThemePreset): Brush {
  const name = m.path
  if (name.startsWith('ChatWnd.chatting_back') || m.finish === 'system') {
    const top = name.endsWith('2'), foot = name.endsWith('1')
    const flat = p === 'graphite' || p === 'bastion'
    return (x, y, l, a) => {
      const side = Math.min(x, 347 - x)
      const depth = top ? y : foot ? 44 - y : m.finish === 'system' ? 17 - y : Infinity
      const edge = Math.min(side, depth)
      if (edge <= 0) return ink(trim, 18)
      if (edge === 1) return ink(trim, top && y === 1 ? 139 : x === 1 ? 115 : 93)
      if (p === 'standard') return l > 68 ? metal(l) : ink(panel, 88 + l * 1.55)
      if (foot && y === 22) return ink(trim, 61)
      if (!flat && depth < 6 && side < 30) {
        const d = side + depth
        if (d === 7) return ink(decor, top ? 129 : 98)
        if (depth === 3 && side > 7) return ink(accent, 136 - (side - 7) * 4)
      }
      if (top && y < 16) return ink(panel, 128 + (flat ? 0 : (16 - y) * 1.4))
      return ink(panel, foot ? 89 : a < 100 ? 105 : 128)
    }
  }
  if (name.startsWith('ChatWnd.chatting_tab')) {
    const active = name.endsWith('1'), hot = name.endsWith('_over')
    const flat = p === 'graphite'
    return (x, y, l) => {
      const d = Math.min(x, 63 - x)
      if (p === 'standard') return l > 70 ? metal(l, active || hot ? accent : trim) : ink(button, 76 + l)
      if (y === 0 || !d || y >= 20) return ink(trim, y === 0 ? 80 : 24)
      if (y >= 17) {
        if (active && !flat && Math.abs(31.5 - x) + Math.abs(18 - y) < 2) return ink(decor, 161)
        if (active && y === 18 && d >= 4) return ink(accent, 162 - 2 * d)
        return ink(active || hot ? accent : trim, y === 19 ? 46 : 84)
      }
      if (d === 1) return ink(active || hot ? accent : trim, x === 1 ? 108 : 71)
      const curve = flat ? 0 : Math.abs(y - 12) * 2
      return ink(button, (active ? 130 : hot ? 123 : 83) + curve)
    }
  }
  const over = name.endsWith('_over')
  const down = name.endsWith('_down') || name.endsWith('2') || name.endsWith('On')
  const scroll = name.startsWith('SCROLLBAR.')
  if (scroll) {
    const top = /bartop/i.test(name), bottom = /barbottom/i.test(name)
    return (x, y) => {
      const edge = Math.min(x, 13 - x, top ? y : bottom ? 6 - y : Infinity)
      if (edge < 0) return ink(trim, 14)
      if (edge === 0) return ink(over ? accent : trim, top && y === 0 || x === 0 ? 142 : 76)
      return ink(down ? panel : button, 121 + (over ? 11 : 0) + (5 - Math.abs(5 - x)) * 3)
    }
  }
  const fold = name.startsWith('QuestWnd.')
  const plus = /plus/i.test(name)
  return (x, y, l) => {
    const d = Math.min(x, 13 - x, y, 13 - y)
    if (d < 0) return ink(trim, 24)
    if (d === 0) return ink(over ? accent : trim, x === 0 || y === 0 ? 126 : 75)
    if (fold) {
      const u = Math.abs(x - 6.5), v = Math.abs(y - 6.5)
      if (u <= 4 && v <= 4 && (v < 1 || plus && u < 1)) return ink(over ? accent : decor, 153)
      return ink(button, 124 - y * 3)
    }
    return l > 102 ? metal(l, over ? accent : decor) : ink(button, 59 + l * .84 - Number(down) * 24)
  }
}

function shortcuts(m: Material, p: ThemePreset): Brush {
  if (m.path.startsWith('AutoShotItemWnd.')) {
    if (m.path.includes('shotbg_')) return (x, y, l) =>
      x > 1 && x < 26 && y > 1 && y < 26 ? ink(slot, 75 + l) : metal(l)
    if (m.path.endsWith('AutoShot_Panel')) return (_x, _y, l) => metal(l)
  }
  if (m.path.includes('SlotGroupBox')) {
    // These are overlays on slots 5–8, not the 12-cell row. Painting a
    // second plate here makes a permanent dark band. Gamepad is separate.
    if (p !== 'standard' && !m.path.includes('GamePad')) return () => clear
    return (_x, _y, l) => ink(slot, 90 + l)
  }
  if (m.path.includes('NumberGroupBox')) return () => ink(slot)
  if (m.path.includes('SlotGroupLine')) return () => ink(trim)
  if (/Select|Back_Over/.test(m.path)) return (_x, _y, l) => ink(accent, 66 + l * .54)
  return control(m, p)
}

function inventory(m: Material, p: ThemePreset): Brush {
  const { path } = m
  if (/Btn|Button/i.test(path)) return control(m, p)
  if (path.includes('EquipBg')) return (_x, _y, l) =>
    l <= 66 ? ink(panel, 103 + l) : ink(accent, 38 + (l - 66) * .85)
  const active = /Over|Down|Undrag/.test(path)
  if (active) return (_x, _y, l) => ink(accent, 75 + l * .36)
  const outline = /_Frame$/.test(path)
  return (_x, _y, l, a) => {
    if (outline) return metal(l)
    if (l > 36) return metal(l, l > 128 ? decor : trim)
    // Each atlas has its own pitch. The native mask already contains
    // exact slot boundaries and gutters, including the cropped final row.
    if (l === 0 && a >= 150) return ink(trim, 22)
    return ink(slot, l === 0 ? 128 : 105 + l)
  }
}

// Colour the frame, never the payload. Inventory and system menu icons are
// authored on 39×40 and 34×34 rectangles in larger power-of-two atlases.
// Compute the mask from the stock material, so every frame, hover and press
// keeps its original artwork rather than inheriting the last painted frame.
function detail(m: Material, p: ThemePreset): Brush {
  const name = m.path
  const over = /_over$/i.test(name)
  const pressed = /(_down|_drag|OnBtn|On)$/i.test(name)
  const delta = pressed ? -23 : over ? 15 : 0
  const edge = over ? accent : trim
  switch (m.finish) {
    case 'weight': return (_x, _y, l) => ink(accent, 38 + l * .66)
    case 'news': {
      // The visible face is 76×23, with a fixed metallic rim and a translucent
      // pulse. Follow the source gradient rather than painting the atlas padding.
      const lit = over || name.endsWith('02')
      return (x, y, l) => {
        if (x < 3 || x >= 73 || y < 5 || y === 22) return metal(l, over ? accent : trim)
        if (lit) return ink(accent, (over ? 36 : 24) + l * .59)
        return ink(button, p === 'graphite' ? 116 + .31 * l : 68 + Math.min(l, 74) * 1.31)
      }
    }
    case 'ribbon': {
      // Only scanlines and the immutable bevel follow the control's
      // native split metadata. Never stamp ornament into stretched texels.
      const hot = /_over($|_)/i.test(name)
      const selected = /_selected$/i.test(name)
      const disabled = /disable/i.test(name)
      const glyph = /NewButton\.(quest_btn|shop_btn|teleport_btn|bag_btn|helpful_btn)|Achiv\.(Done|Reset|Go)_DF/i.test(name)
      const w = m.split[2] ?? m.width
      const h = m.split[5] ?? m.height
      const lift = disabled ? -35 : pressed ? -22 : hot ? 20 : selected ? 15 : 0
      return (x, y, l, a) => {
        if (glyph && x > 3 && x < 32 && y > 2 && y < h - 3 && l > 86) return original
        const d = Math.min(x, w - x - 1, y, h - y - 1)
        if (d < 1 || (a < 80 && l < 50)) return ink(trim, 24 + l * .39)
        if (selected && y >= h - 3) return ink(accent, 147 - (h - y) * 11)
        if (d === 1 || l > 143) return ink(hot || selected ? accent : trim, 40 + l * .56 + lift)
        const light = p === 'graphite' ? 85 + l * .39 : 55 + l * .86
        return ink(button, light + lift)
      }
    }
    case 'letter': {
      const selected = name.endsWith('_selected')
      const disabled = name.endsWith('_disable')
      return (x, y, l) => {
        const d = Math.min(x, 31 - x, y, 22 - y)
        if (d < 1) return ink(trim, 28)
        if (d === 1) return ink(selected || over ? accent : trim, disabled ? 52 : 63 + l * .5)
        // The large A/B/C letters are part of the native texture.
        if (x >= 6 && x <= 25 && y > 2 && y < 20 && l > (selected ? 127 : 83))
          return ink(disabled ? trim : decor, disabled ? 80 : 81 + l * .48)
        return ink(button, (selected ? 100 : disabled ? 39 : 64) + l * .64 + delta)
      }
    }
    case 'ranking': return (_x, _y, l) => ink(button, 73 + l * .65)
    case 'exchangeRail': {
      const center = name.endsWith('Center'), left = name.endsWith('Left')
      return (x, y, l) => {
        const margin = center ? Math.min(x, 127 - x) : left ? x : 15 - x
        if (!center && margin < 5) return metal(l)
        if (!y) return ink(trim, 19)
        if (y === 1) return ink(trim, 121)
        if (y === 2) return ink(trim, 51)
        if (center && p !== 'graphite') {
          const u = Math.abs(x - 63.5), v = Math.abs(y - 6)
          if (u + v < 3) return ink(decor, 148)
          if (Math.abs(u + v - 4.5) <= .51) return ink(accent, 116)
          if (margin > 5 && u > 5 && y === 6) return ink(trim, 120 - u * 1.5)
        }
        return ink(panel, 80 + Math.max(0, 20 - y) * 2)
      }
    }
    case 'serverPanel': {
      if (name.endsWith('WE_TopImg')) return (_x, _y, l) => l > 130 ? original : ink(panel, 31 + l * 1.54)
      if (name.endsWith('WE_Frame_BgLight')) return (_x, _y, l) =>
        ink(l > 172 ? decor : accent, 15 + l * .65)
      if (/^AbilityWnd\.AbilityBg/.test(name))
        return (_x, _y, l) => l > 70 ? metal(l, accent) : ink(panel, 50 + l * 1.44)
      if (/Pattern|Deco|Divider|_Line/i.test(name) && !name.endsWith('GroupDeco_DF'))
        return (_x, _y, l) => ink(l > 115 ? trim : panel, 52 + l * .55)
      if (/Header0|HeaderText|HeaderLong/.test(name))
        return (_x, _y, l) => ink(l > 87 ? trim : button, 55 + l * .86)
      return (_x, _y, l) => l >= 58 ? metal(l) : ink(panel, 70 + l * 1.04)
    }
    case 'tooltip': {
      // A tooltip is a 3×3 set of independent 8px sheets. Only the outside
      // edges are rails; all shared and repeating edges join the same fill.
      const piece = Number(name.at(-1)) - 1
      const u = piece % 3, v = Math.floor(piece / 3)
      return (x, y) => {
        const d = Math.min(u === 0 ? x : u === 2 ? 7 - x : Infinity, v === 0 ? y : v === 2 ? 7 - y : Infinity)
        if (!d) return ink(trim, 24)
        if (d === 1) return ink(trim, 96)
        return ink(panel, 103)
      }
    }
    case 'parchment': {
      const pattern = /BackPattern|_Pattern|DecoBg|TopBg/.test(name)
      return (_x, _y, l) => {
        if (pattern) return ink(l > 148 ? decor : accent, 48 + l * .55)
        return l > 76 ? metal(l) : ink(panel, 77 + l * 1.22)
      }
    }
    case 'reward': {
      const glowing = name.endsWith('Highlight')
      return (x, y, l) => {
        const rim = Math.min(x, 75 - x, y, 115 - y)
        if (!rim) return ink(glowing ? accent : trim, (glowing ? 122 : 54) + l * .28)
        if (l > 86) return metal(l, glowing ? decor : trim)
        if (x >= 16 && x < 60 && y >= 36 && y < 80) return ink(slot, 61 + l)
        return ink(glowing ? button : slot, (glowing ? 100 : 61) + l * 1.3)
      }
    }
    case 'track': return (_x, y, l) => l > 83 ? metal(l) : ink(panel, 70 + y * 5)
    case 'socket': return (_x, _y, l, a) => {
      if (l > 105) return metal(l, over || l > 189 ? accent : trim)
      if (l > 52) return metal(l)
      return ink(slot, (a < 64 ? 57 : 89) + l)
    }
    case 'filigree': return (_x, _y, l) => ink(l > 170 ? decor : accent, 42 + l * .57)
    case 'system': return chatBrush(m, p)
    case 'check': {
      const checked = name.includes('checked'), disabled = name.includes('unable')
      if (name.startsWith('WorldExchangeWnd.')) return (x, y, l) => {
        const d = Math.min(x, 15 - x, y, 15 - y)
        if (!d) return ink(trim, 19)
        if (d === 1) return ink(checked ? accent : trim, disabled ? 65 : 116)
        if (checked && l > 80) return ink(disabled ? trim : decor, disabled ? 92 : 151)
        return ink(button, disabled ? 55 : 78 + .45 * l)
      }
      return (x, y, l) => {
        if (x >= 12 || y >= 12) return original
        const d = Math.min(x, y, 11 - x, 11 - y)
        if (checked && l > (disabled ? 68 : 91) && (d > 0 || y < 2 && x > 8 || x === 0 && y === 5)) {
          return ink(disabled ? trim : decor, disabled ? 84 : 126 + l * .23)
        }
        if (!d) return ink(disabled ? trim : checked ? accent : trim,
          (disabled ? 58 : 113) + (x === 0 || y === 0 ? -16 : 9))
        return ink(button, (disabled ? 54 : checked ? 105 : 71) + l * .31)
      }
    }
    case 'signal':
      // Leave the opaque symbol in its native hue. Only the translucent
      // light around it belongs to the preset, preserving all animation alpha.
      return (_x, _y, l, a) => a >= 240 ? original : ink(accent, 38 + l * .55)
    case 'menu': {
      const inventory = name.startsWith('InventoryWnd.') || name.startsWith('MacroWnd.')
      const nominal = /^(ConsoleBtn\.|Icon\.Icon_df_Min_)/i.test(name) ? 32 : name.startsWith('Icon.') ? 36 : 34
      const w = inventory ? 39 : nominal, h = inventory ? 40 : nominal
      return (x, y, l) => {
        const d = Math.min(x, y, w - 1 - x, h - 1 - y)
        if (d < 0) return original
        if (!d) return ink(panel, 37 + l * .36)
        if (d === 1) return ink(edge, 71 + l * .42 + delta)
        if (d === 2 && inventory) return ink(button, 51 + l * .52 + delta)
        return original
      }
    }
    case 'badge': {
      // Preserve the coloured insignia, including the red play symbol.
      const map = name.startsWith('Minimap.')
      const round = name.startsWith('RadarMap.')
      return (x, y, l) => {
        if (map) {
          const radius = Math.hypot(x - 15.5, y - 15.5)
          if (radius > 12.5) return original
          if (radius > 9) return metal(l, over ? accent : trim)
          if (l > 124) return ink(decor, 154 + delta)
          return ink(button, 52 + l + delta)
        }
        const d = round ? 10 - Math.hypot(x - 9.5, y - 9.5) : Math.min(x, y, 15 - x, 15 - y)
        if (d < 0) return original
        if (d < 1) return ink(edge, 67 + l * .46 + delta)
        if (d < 2) return ink(button, 72 + l * .42 + delta)
        return original
      }
    }
    case 'column': return (_x, y, l) => y < 1 || y === 14 || l > 115 ?
      ink(edge, 49 + l * .52 + delta) : ink(button, 68 + l * .66 + delta)
    case 'slider': return (_x, _y, l) => l > 87 ? metal(l) : ink(button, 45 + l)
    case 'glass': return (_x, _y, l) => l > 89 ? metal(l) : ink(button, 52 + l)
    case 'plate': return (_x, _y, l) => l > 77 ? metal(l, edge) : ink(button, 41 + l * 1.1 + delta)
    case 'glyph': return (_x, _y, l) => {
      if (l > 137) return ink(over ? accent : decor, 75 + l * .39 + delta)
      if (l > 75) return ink(edge, 26 + l * .72 + delta)
      return ink(button, 44 + l * 1.12 + delta)
    }
    default: throw Error('Unexpected artwork: ' + name)
  }
}

export function brush(m: Material, p: ThemePreset): Brush {
  if (m.finish) return detail(m, p)
  if (m.file === 'chat' || m.path.startsWith('ChatWnd.')) return chatBrush(m, p)
  if (m.path.startsWith('Windows.')) return windowFace(m, p)
  if (m.path === 'ItemWindow.SlotBox_Default') return inventory(m, p)
  switch (m.group) {
    // All special controls are explicit families. An untagged server
    // surface indicates a broken profile rather than a generic window.
    case 'services': case 'community': case 'exchange':
    case 'special': case 'achievements': case 'olympiad':
      throw Error('Missing finish for ' + m.path)
    case 'radar': return radar(m, p)
    case 'inventory': return inventory(m, p)
    case 'shortcuts': return shortcuts(m, p)
    case 'controls': return control(m, p)
    case 'windows':
      if (m.path.startsWith('Frames.')) return frame(m, p)
      if (m.path.startsWith('Divider.')) return (_x, _y, l) => ink(trim, 65 + l * .51)
      if (m.path.endsWith('LineBack')) return () => ink(trim, 108)
      return (_x, _y, l) => l > 63 ? ink(trim, l) : ink(panel, l * 3.2)
    case 'hud':
      if (m.path.startsWith('Gauges.') || m.path.startsWith('StatusWnd.')) {
        // A shared vertical ramp avoids seams between Left / Center / Right.
        return (_x, y, l) => l > 65 ? ink(trim, l * .84) :
          ink(panel, p === 'standard' ? l * 3 : 69 + y * 42 / m.height)
      }
      return (_x, _y, l) => l < 63 ? ink(panel, 49 + l * 2) : ink(trim, l * .85)
  }
}
