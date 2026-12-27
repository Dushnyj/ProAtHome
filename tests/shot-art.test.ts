import assert from 'node:assert/strict'
import test from 'node:test'
import { materials, paint, stockPixels } from '../src/theme/materials.ts'
import { themeDefaults, themePresets } from '../src/theme/settings.ts'

const parts = materials.filter(m => m.path.startsWith('AutoShotItemWnd.'))

test('AutoShot: all nine chrome textures follow the shortcut mask, preserving native padding and the item opening', () => {
  assert.equal(parts.length, 9)
  for (const m of parts) {
    assert.equal(m.file, 'vitality')
    assert.equal(m.group, 'shortcuts')
    assert(!/activate|effect|count/i.test(m.path))
    const stock = stockPixels(m)
    const distinct = new Set<string>()
    for (const preset of themePresets) {
      const style = { ...themeDefaults, preset }
      const out = paint(m, style)
      assert.deepEqual(paint(m, { ...style, groups: { ...style.groups, shortcuts: false } }), stock)
      if (preset === 'standard') assert.deepEqual(out, stock)
      for (let i = 3; i < out.length; i += 4) assert.equal(out[i], stock[i], m.path)
      distinct.add(Buffer.from(out).toString('base64'))
    }
    assert.equal(distinct.size, themePresets.length, m.path)
  }
})

test('AutoShot: fading the shortcut bed leaves the icon frame and sword legible', () => {
  const active = { ...themeDefaults, preset: 'moon' } as const
  const style = active.styles.moon
  const faded = { ...active, styles: { ...active.styles,
    moon: { ...style, opacity: { ...style.opacity, cells: 0 } } } }
  let wells = 0
  for (const m of parts) {
    const first = paint(m, active), second = paint(m, faded)
    if (!m.path.includes('.shotbg_')) {
      assert.deepEqual(first, second, m.path)
      continue
    }
    wells++
    const alpha = (x: number, y: number) => 4 * (y * m.width + x) + 3
    assert.equal(second[alpha(12, 12)], 0)
    assert.equal(second[alpha(1, 13)], first[alpha(1, 13)])
    assert(first[alpha(1, 13)]! > 0)
  }
  assert.equal(wells, 4)
})
