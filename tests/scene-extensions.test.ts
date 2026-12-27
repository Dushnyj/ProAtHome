import test from 'node:test'
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import { materials, stockPixels } from '../src/theme/materials.ts'
import { requiredMaterials } from '../src/theme/catalog.ts'
import { previewMaterial } from '../src/theme/index.ts'
import { themeDefaults, themePresets } from '../src/theme/settings.ts'
import { extraMode } from '../tools/studio/scene-extra-panels.ts'
import content from '../assets/theme/scene-content.json' with { type: 'json' }

test('The offline renderer cannot hide a themed part behind a stock image', () => {
  const keys = new Map(materials.map(m => [m.file + ':' + m.path.toLowerCase(), m]))
  for (const [id, part] of Object.entries(content)) {
    const name = id.indexOf(':')
    assert(!keys.has(id.slice(0, name + 1) + id.slice(name + 1).toLowerCase()), id)
    assert.equal(inflateSync(Buffer.from(part.pixels, 'base64')).length, part.width * part.height * 4)
  }
  for (const [id, spec] of requiredMaterials) {
    const m = keys.get(id)
    assert(m, 'Missing compiled state or frame: ' + id)
    assert.equal(m.group, spec.group)
    assert.equal(m.finish, spec.finish)
    assert.equal((m.mips?.length ?? 0) + 1, spec.levels)
  }
})

test('All 15 extra shortcut records have 12 unique cells inside the usable plate', () => {
  for (const index of [0, 1, 2] as const) {
    const modes = new Set<string>()
    for (let turn = 0; turn < 5; turn++) {
      const strip = extraMode(index, turn)
      modes.add(strip.w + '×' + strip.h)
      const occupied = new Set<string>()
      for (let i = 0; i < 12; i++) {
        const [x, y] = strip.slot(i)
        assert(x >= 0 && y >= 0 && x + 34 <= strip.w && y + 34 <= strip.h)
        for (let dx = 0; dx < 34; dx++) for (let dy = 0; dy < 34; dy++)
          occupied.add((x + dx) + ':' + (y + dy))
      }
      assert.equal(occupied.size, 12 * 34 * 34)
    }
    assert.equal(modes.size, 5)
    assert.deepEqual(extraMode(index, 5).slot(11), extraMode(index, 0).slot(11))
  }
})

test('Tooltip skins retain the two-pixel rails, preserve payload, and fade without affecting other controls', () => {
  const tips = materials.filter(m => m.finish === 'tooltip')
  assert.equal(tips.length, 18)
  for (const preset of themePresets) {
    const normal = { ...themeDefaults, preset }
    const style = normal.styles[preset]
    const hidden = { ...normal, styles: { ...normal.styles,
      [preset]: { ...style, opacity: { ...style.opacity, tips: 0 } } } }
    for (const part of tips) {
      const out = previewMaterial(part, hidden)
      const center = 4 * (4 * 8 + 4)
      assert.equal(out[center + 3], 0, preset + ':' + part.path)
      if (part.path.endsWith('1')) assert.equal(out[3], stockPixels(part)[3])
    }
    for (const key of ['Control.CheckBox', 'Button.Button_DF', 'ChatWnd.chatting_back2']) {
      const m = materials.find(t => t.path === key)!
      assert.deepEqual(previewMaterial(m, normal), previewMaterial(m, hidden))
    }
  }
})

test('Refinery chains are complete; map terrain, status fills and symbol pixels stay outside the theme', () => {
  const sockets = materials.filter(m => m.path.startsWith('RefineryWnd.refineslot'))
  assert.equal(sockets.length, 5)
  for (const part of sockets) {
    assert.equal(part.width, 64)
    assert.equal(part.height, 64)
    assert.equal(part.mips?.length, 6)
    assert.equal(part.mips?.at(-1)?.length, 16)
  }
  const signals = materials.filter(m => m.finish === 'signal')
  assert.equal(signals.length, 5)
  for (const m of signals) {
    const raw = stockPixels(m), out = previewMaterial(m, { ...themeDefaults, preset: 'moon' })
    let glow = 0
    for (let i = 0; i < raw.length; i += 4) {
      assert.equal(raw[i + 3], out[i + 3])
      if (raw[i + 3]! >= 240) assert.deepEqual(out.subarray(i, i + 3), raw.subarray(i, i + 3))
      else if (raw[i + 3] && raw[i] !== out[i]) glow++
    }
    assert(glow > 0)
  }
  assert(!materials.some(m => /\.worldmap|\.MacroIcon|\.ItemCountNum|^Nwindow\.|_Attribute_\w+_(?:Left|Right|Center)$/i.test(m.path) &&
    !m.path.includes('_bg_')))
})
