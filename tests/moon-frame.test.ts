import assert from 'node:assert/strict'
import { test } from 'node:test'
import { materials, paint, stockPixels } from '../src/theme/materials.ts'
import { themeDefaults, type ThemeSettings } from '../src/theme/settings.ts'

const moon = { ...themeDefaults, preset: 'moon' } as const
const custom: ThemeSettings = { ...moon, styles: { ...moon.styles, moon: {
  ...moon.styles.moon, colors: { ...moon.styles.moon.colors,
    panel: '#281924', trim: '#B38663', decor: '#FFE0B1', accent: '#FF4533' },
} } }
const clear: ThemeSettings = { ...moon, styles: { ...moon.styles, moon: {
  ...moon.styles.moon, opacity: { ...moon.styles.moon.opacity, slot: 0, cells: 0, shortcuts: 0, panel: 0 },
} } }

function texture(path: string) {
  const m = materials.find(t => t.path === path && (path === 'ItemWindow.SlotBox_Default' || t.file === 'bars'))
  assert(m, path)
  return m
}
function pixel(bytes: Uint8Array, width: number, x: number, y: number) {
  const i = 4 * (width * y + x)
  return bytes.slice(i, i + 4)
}
test('Moon: every title seam is identical in RGBA, including an independently recolored trim', () => {
  for (const style of [moon, custom, clear]) {
    const sample = (name: string) => {
      const m = texture('Frames.Frame_DF_Hor_Large_' + name)
      const image = paint(m, style)
      return (x: number, y: number) => pixel(image, m.width, x, y)
    }
    const l = sample('Left'), r = sample('Right'), mid = sample('Center'), rail = sample('Tile')
    for (let y = 0; y < 38; y++) {
      for (const p of [l(31, y), mid(0, y), mid(127, y), r(0, y), rail(1, y), rail(2, y), rail(3, y)]) {
        assert.deepEqual(p, rail(0, y), 'lid seam at y=' + y)
      }
    }
  }
})
test('Moon: paint channels alter the relief, not the silhouette; no pattern repeats on stretched sides', () => {
  for (const path of ['Windows.Windows_DF_Large_Bg', 'Frames.Frame_DF_Hor_Large_Center']) {
    const m = texture(path)
    const raw = stockPixels(m), a = paint(m, moon), b = paint(m, custom)
    assert.notDeepEqual(a, b)
    for (let i = 3; i < a.length; i += 4) {
      if (!raw[i]) assert.equal(a[i], 0)
      assert.equal(a[i], b[i])
    }
    if (!m.split.length) continue
    for (let y = 27; y < 98; y++) assert.deepEqual(a.slice(y * 512, (y + 1) * 512), a.slice(27 * 512, 28 * 512))
    for (let x = 32; x < 96; x++) for (let y = 0; y < 128; y++) {
      assert.deepEqual(pixel(a, 128, x, y), pixel(a, 128, 32, y))
    }
  }
})
test('Moon: inventory atlases and shortcut wells stay aligned, with no pixels in empty atlas regions', () => {
  for (const [path, pitch] of [
    ['ItemWindow.ItemWindow_DF_SlotBox', 37], ['ItemWindow.ItemWindow_DF_Slotbox_2x2', 36],
    ['ItemWindow.ItemWindow_DF_SlotBox_3x2', 37], ['ItemWindow.ItemWindow_DF_SlotBox_4x2', 38],
    ['ItemWindow.SlotBox_Default', 34],
  ] as const) {
    const m = texture(path)
    const src = stockPixels(m), shown = paint(m, moon), hidden = paint(m, clear)
    for (let i = 3; i < shown.length; i += 4) {
      assert.equal(hidden[i], 0, path + ' alpha at ' + i)
      if (!src[i]) assert.equal(shown[i], 0)
    }
    const offset = pitch === 34 ? 0 : 1
    assert.notDeepEqual(pixel(shown, m.width, offset, 15), pixel(shown, m.width, 16, 15))
    if (pitch === 34) continue
    for (let j = 0; j < 36; j++) for (let k = 0; k < 36; k++) {
      assert.deepEqual(pixel(shown, m.width, k, j), pixel(shown, m.width, k + pitch, j))
    }
  }
})
