import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { decode } from 'utx-engine/native'
import { strips } from '../src/bars/profile.ts'
import { vitalityTiles } from '../src/bars/vitality-render.ts'
import { materials, native, paint, palette, stockPixels, type ThemeFile } from '../src/theme/materials.ts'
import { colorKeys, opacityKeys, themeDefaults, themeGroups, themePresets } from '../src/theme/settings.ts'

function tile(path: string, file: ThemeFile = 'bars') {
  const match = materials.find(t => t.file === file && t.path === path)
  assert(match, path)
  return match
}
const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
const authored = themePresets.filter(p => p !== 'standard')

test('stock catalog: native level geometry, no collisions with gauge writers, disabled groups retain originals', () => {
  const paths = new Set<string>()
  const disabled = { ...themeDefaults, preset: 'moon' } as const
  const owned = new Set([...strips, ...vitalityTiles.filter(tile => tile.writable)].map(t => t.path.toLowerCase()))
  for (const group of themeGroups) assert(materials.some(m => m.group === group))
  for (const m of materials) {
    const id = m.file + ':' + m.path.toLowerCase()
    assert(!paths.has(id) && !owned.has(m.path.toLowerCase()), id)
    paths.add(id)
    assert(!/lifeForce.*_0\d$|\.RadarMap_DF_(icn|region)|_key_|Login\./i.test(m.path), m.path)
    const raw = native(m)
    const bytes = m.format === 'RGBA8' ? 4 * m.width * m.height :
      Math.ceil(m.width / 4) * Math.ceil(m.height / 4) * (m.format === 'DXT1' ? 8 : 16)
    assert.equal(raw.length, bytes)
    const img = stockPixels(m)
    assert.deepEqual(decode(m.format, m.width, m.height, raw).rgba, img)
    assert.equal(paint(m, themeDefaults), img)
    assert.equal(paint(m, { ...disabled, groups: { ...themeDefaults.groups, [m.group]: false } }), img)
    raw[0] = raw[0]! ^ 255
    assert.notEqual(native(m)[0], raw[0], 'native data must be an independent copy')
  }
})

test('all presets preserve alpha holes, corner guides, compass readability and clean source pixels', () => {
  const face = tile('Windows.Windows_DF_Large_Bg')
  const center = tile('Frames.Frame_DF_Hor_Large_Center')
  const ring = tile('RadarMap.RadarMap_DF_Highlight')
  const source = digest(stockPixels(face))
  const shapes = new Set<string>(), circles = new Set<string>()
  for (const preset of authored) {
    const t = { ...themeDefaults, preset }
    const panel = paint(face, t)
    shapes.add(digest(panel))
    circles.add(digest(paint(ring, t)))
    for (const m of [face, ring, center, tile('ItemWindow.ItemWindow_DF_SlotBox')]) {
      const result = paint(m, t), base = stockPixels(m)
      assert.equal(result.length, base.length)
      for (let i = 3; i < result.length; i += 4) {
        if (base[i] || !result[i]) continue
        // Only the artist's kitten can extend outside an original mask.
        // The exact alpha footprint is verified in moon-radar.test.ts.
        const x = (i >> 2) % m.width, y = Math.floor((i >> 2) / m.width)
        assert(m === ring && preset === 'moon' && x < 67 && y >= 130 && y < 180 &&
          Math.hypot(x - 89.5, y - 89.5) >= 78, m.path + ':' + preset)
      }
    }
    const header = paint(center, t), track = paint(tile('Frames.Frame_DF_Hor_Large_Tile'), t)
    for (let y = 10; y < 38; y++) {
      const line = track.subarray(y * 16, y * 16 + 4)
      for (const x of [0, 127]) {
        const pos = (y * 128 + x) * 4
        assert.deepEqual(header.subarray(pos, pos + 3), line.subarray(0, 3), preset + ' header seam at ' + y)
      }
    }
    // No pattern inside the nine-slice stretch region of the window.
    for (const [x, y] of [[32, 27], [95, 97], [78, 40]] as const) {
      const pos = (y * 128 + x) * 4
      assert.deepEqual(panel.subarray(pos, pos + 3), panel.subarray(64 * 129 * 4, 64 * 129 * 4 + 3))
    }
    assert.equal(digest(stockPixels(face)), source)
    assert.deepEqual(paint(face, t), panel)
  }
  assert.equal(shapes.size, authored.length)
  assert.equal(circles.size, authored.length)
})

test('manual channel overrides, linked defaults, independent body alpha and preset switching', () => {
  const sample = tile('Windows.Windows_DF_Large_Bg')
  const main = { ...themeDefaults, preset: 'moon' } as const
  const style = main.styles.moon
  const src = paint(sample, main)
  const opacity = { ...style.opacity, panel: 0 }
  const styles = { ...main.styles, moon: { ...style, opacity } }
  const transparent = paint(sample, { ...main, styles })
  const at = (x: number, y: number) => 4 * (128 * y + x)
  assert.equal(transparent[at(64, 64) + 3], 0)
  assert.equal(transparent[at(6, 66) + 3], src[at(6, 66) + 3])
  const color = { ...style.colors, panel: '#5A23FF' }
  const t = { ...main, styles: { ...main.styles, moon: { ...style, colors: color } } }
  const pixels = paint(sample, t)
  assert.deepEqual([...pixels.subarray(at(64, 64), at(64, 64) + 3)], [90, 35, 255])
  assert.notEqual(palette(main).button, palette(t).button)
  assert.notEqual(palette(main).slot, palette(t).slot)
  const lock = { ...t.styles, moon: { ...style, colors: { ...color, button: '#123456' } } }
  assert.equal(palette({ ...t, styles: lock }).button, '#123456')
  const radar = tile('RadarMap.RadarMap_DF_Highlight')
  for (const key of colorKeys) {
    const colors = { ...style.colors, [key]: '#8A1072' }
    const manual = { ...main, styles: { ...main.styles, moon: { ...style, colors } } }
    assert(materials.some(m => !Buffer.from(paint(m, manual)).equals(paint(m, main))), key)
  }
  for (const key of opacityKeys) {
    const opacity = { ...style.opacity, [key]: 0 }
    const manual = { ...main, styles: { ...main.styles, moon: { ...style, opacity } } }
    assert(materials.some(m => m.opacityKey === key && !Buffer.from(paint(m, manual)).equals(paint(m, main))), key)
  }
  assert.deepEqual(paint(radar, main), paint(radar, { ...main, styles }))
  assert.deepEqual(paint(sample, main), src)
})

test('Authored plates eliminate the extra central shortcut stripe without changing the controls or gamepad', () => {
  for (const file of ['bars', 'vitality'] as const) {
    for (const axis of ['', 'V']) {
      const strip = tile('ShortcutWnd.ShortcutWnd_DF_SlotGroupBox' + axis, file)
      assert(stockPixels(strip).some((b, i) => i % 4 === 3 && b > 0))
      for (const preset of authored) {
        const pixels = paint(strip, { ...themeDefaults, preset })
        assert(!pixels.some((b, i) => i % 4 === 3 && b > 0), preset + ' ' + strip.path)
      }
    }
  }
  for (const m of materials.filter(m => /GamePad.*SlotGroupBox/.test(m.path))) {
    assert(paint(m, { ...themeDefaults, preset: 'moon' }).some((b, i) => i % 4 === 3 && b > 0))
  }
})

test('All title strips are continuous, including at zero window opacity; preset relief is not a palette swap', () => {
  const transparency = new Set<string>()
  const pieces = ['Left', 'Tile', 'Center', 'Right'].map(k => tile('Frames.Frame_DF_Hor_Large_' + k))
  const plate = tile('Windows.Windows_DF_Large_Bg')
  const base = tile('Windows.Windows_DF_Small_Vertical_Bg')
  assert.equal(base.group, 'shortcuts')
  assert.equal(tile('Windows.Windows_DF_Small_Vertical_SizeControl_Bg').group, 'hud')
  for (const preset of authored) {
    const theme = { ...themeDefaults, preset }
    const style = theme.styles[preset]
    const hidden = { ...theme, styles: { ...theme.styles,
      [preset]: { ...style, opacity: { ...style.opacity, panel: 0 } } } }
    const painted = pieces.map(m => paint(m, theme))
    for (let j = 0; j < pieces.length; j++) {
      const m = pieces[j]!, rgba = painted[j]!
      assert.deepEqual(paint(m, hidden), rgba, 'Title lost at 0%: ' + preset)
      for (let y = 17; y < 38; y++) {
        const start = j === 0 ? 10 : 0, end = j === 3 ? m.width - 10 : m.width
        for (let x = start; x < end; x++) {
          const i = 4 * (y * m.width + x) + 3
          assert(rgba[i]! >= 220, preset + ' broken rail ' + m.path + ' at ' + x + ':' + y)
        }
      }
    }
    transparency.add(digest(painted[2]!.filter((_, i) => i % 4 === 3)))
    assert.equal(paint(plate, hidden)[4 * (64 * 128 + 64) + 3], 0)
    assert.deepEqual(paint(base, hidden), paint(base, theme), 'Independent shortcut opacity')
  }
  assert(transparency.size >= 4, 'Expected distinct title silhouettes')
})
