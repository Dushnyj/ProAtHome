import assert from 'node:assert/strict'
import test from 'node:test'
import { inflateSync } from 'node:zlib'
import nap from '../assets/theme/inventory-cat.json' with { type: 'json' }
import { materials, stockPixels, paint } from '../src/theme/materials.ts'
import { previewMaterial } from '../src/theme/index.ts'
import { opacityKeys, themeDefaults, themePresets, type OpacityKey } from '../src/theme/settings.ts'
import { layerKey } from '../src/theme/plan.ts'

const moon = { ...themeDefaults, preset: 'moon' as const }
const fade = (key: OpacityKey) => ({ ...moon, styles: {
  ...moon.styles, moon: { ...moon.styles.moon, opacity: { ...moon.styles.moon.opacity, [key]: 0 } },
} })

test('Moon: the sleeping cat is on the equipment floor, never on a slot or the model layer', () => {
  const bed = materials.find(m => m.path === 'InventoryWnd.Inventory_DF_EquipBg')!
  const source = stockPixels(bed)
  const sprite = inflateSync(Buffer.from(nap.data, 'base64'))
  const rgba = paint(bed, moon)
  assert.equal(sprite.length, nap.width * nap.height * 4)
  assert.deepEqual([nap.left, nap.top, nap.width, nap.height], [71, 244, 64, 37])
  let solid = 0
  for (let y = 0; y < nap.height; y++) for (let x = 0; x < nap.width; x++) {
    const src = 4 * (y * nap.width + x)
    const i = 4 * ((y + nap.top) * bed.width + x + nap.left)
    assert.equal(rgba[i + 3], source[i + 3])
    // The supplied illustration has no fully opaque pixels. At >=252,
    // the background contributes at most 3 units per channel.
    if (sprite[src + 3]! < 252) continue
    for (let c = 0; c < 3; c++) {
      const v = sprite[src + c]!
      assert(Math.abs(rgba[i + c]! - Math.round(v + 0.48 * v * (1 - v / 255))) <= 3)
    }
    solid++
  }
  assert(solid > 1300)
  assert.deepEqual(paint(bed, { ...moon, groups: { ...moon.groups, inventory: false } }), source)
  assert.deepEqual(paint(bed, fade('slot')), rgba)
})

test('Every small window, character and menu state resolves to its own game texture', () => {
  for (const [file, fragment, count] of [
    ['targets', 'Control.CheckBox', 4], ['chat', 'ShortcutWnd.shortcut_expand', 6],
    ['chat', 'PlayerStatusWnd.ps_levelback', 1], ['chat', 'InventoryWnd.inventory_trash', 3],
    ['vitality', 'ChatWnd.chatting_system', 1], ['bars', 'Frames.frames_df_btn_close', 3],
    ['vitality', 'InventoryWnd.RollTheGold_anim', 15], ['vitality', 'RadarMap.StreamBtn_anim', 2],
    ['vitality', 'SystemMenuWnd.CoinPurchase_anim', 10],
  ] as const) {
    const set = materials.filter(m => m.file === file && m.path.startsWith(fragment))
    assert.equal(set.length, count, fragment)
    for (const m of set) {
      if (fragment.startsWith('Frames.')) assert.equal(m.mips?.length, 4)
      assert.deepEqual(previewMaterial(m, themeDefaults), stockPixels(m))
      assert(!Buffer.from(previewMaterial(m, moon)).equals(stockPixels(m)), m.path)
    }
  }
})

test('Background sliders never hide unrelated chrome or remove a gauge from HUD', () => {
  for (const key of opacityKeys) {
    const faded = fade(key)
    for (const m of materials) {
      if (m.opacityKey === key) continue
      assert(Buffer.from(paint(m, moon)).equals(paint(m, faded)), key + ' affected ' + m.path)
    }
  }
  for (const file of ['chat', 'targets'] as const) {
    const base = layerKey(file, { gauges: null, theme: moon })
    assert.equal(layerKey(file, { gauges: null, theme: fade('radar') }), base)
  }
})

test('The four checkbox states remain distinct after DXT compression for every preset', () => {
  for (const preset of themePresets) {
    const states = materials.filter(m => m.path.startsWith('Control.CheckBox'))
    const signatures = states.map(m => Buffer.from(previewMaterial(m, { ...moon, preset })).toString('base64'))
    assert.equal(new Set(signatures).size, 4, preset)
  }
})

test('Inventory weight: five warning levels keep a distinct signal even with a custom accent', () => {
  const fills = materials.filter(m => m.file === 'bars' && /^Gauges\.Gauge_DF_Large_Weight_(Left|Center|Right)[1-5]$/.test(m.path))
  assert.equal(fills.length, 15)
  for (const preset of themePresets) for (const accent of [null, '#00FFFF', '#000000', '#FFFFFF']) {
    const style = themeDefaults.styles[preset]
    const styles = { ...themeDefaults.styles, [preset]: { ...style, colors: { ...style.colors, accent } } }
    const theme = { ...themeDefaults, preset, styles }
    const levels = new Map<number, number>()
    for (const m of fills) {
      assert.deepEqual([m.group, m.width, m.height, m.format], ['inventory', 4, 16, 'RGBA8'])
      const pixels = previewMaterial(m, theme)
      const stock = stockPixels(m)
      if (preset === 'standard' && !accent) assert.deepEqual(pixels, stock)
      else assert.notDeepEqual(pixels, stock)
      for (let i = 3; i < pixels.length; i += 4) assert.equal(pixels[i], stock[i])
      if (m.path.includes('_Center')) {
        // The middle of the coloured band fades from amber to red.
        const i = 4 * (7 * m.width + 1)
        levels.set(Number(m.path.at(-1)), pixels[i + 1]!)
        if (m.path.endsWith('5')) assert(pixels[i]! > pixels[i + 1]! && pixels[i]! > pixels[i + 2]!)
      }
    }
    for (let level = 1; level < 5; level++) assert(levels.get(level)! > levels.get(level + 1)!,
      preset + ': warning ' + level + ' vs ' + (level + 1))
  }
})

test('Alt+B news: keep the full native pulse and hover, with no server images in the write set', () => {
  const states = ['01', '02', '01_over'].map(frame =>
    materials.find(m => m.file === 'vitality' && m.path === 'Tab.NewsTab_anim' + frame)!)
  assert(!materials.some(m => m.file === 'community' && /^cb\./i.test(m.path)))
  for (const preset of themePresets) {
    const signatures = new Set<string>()
    for (const m of states) {
      assert(m)
      assert.deepEqual([m.group, m.width, m.height, m.format], ['community', 128, 32, 'RGBA8'])
      const rgba = previewMaterial(m, { ...themeDefaults, preset }), stock = stockPixels(m)
      if (preset === 'standard') assert.deepEqual(rgba, stock)
      else assert.notDeepEqual(rgba, stock)
      for (let i = 3; i < rgba.length; i += 4) assert.equal(rgba[i], stock[i])
      const sample = 4 * (7 * m.width + 20)
      signatures.add(Buffer.from(rgba.subarray(sample, sample + 3)).toString('hex'))
    }
    assert.equal(signatures.size, 3, preset)
  }
})
