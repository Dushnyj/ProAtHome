import { test } from 'node:test'
import assert from 'node:assert/strict'
import { materials, stockPixels, paint } from '../src/theme/materials.ts'
import { themeDefaults } from '../src/theme/settings.ts'

test('Moon: control glyphs retain native alpha; horizontal button stretches are uniform across states', () => {
  const palette = { ...themeDefaults, preset: 'moon' } as const
  const states = new Set<string>()
  for (const m of materials.filter(m => m.group === 'controls')) {
    const source = stockPixels(m), out = paint(m, palette)
    assert.deepEqual(out.filter((_, i) => i % 4 === 3), source.filter((_, i) => i % 4 === 3), m.path)
    if (!/^Button\.Button_DF($|_(Click|Over|Disable)$)/.test(m.path) || !m.split.length || m.file !== 'bars') continue
    states.add(Buffer.from(out).toString('base64'))
    for (let y = 0; y < m.split[5]!; y++) {
      const start = 4 * (y * m.width + m.split[0]!)
      if (out[start + 3] === 255 && out[start + 7] === 255) assert.deepEqual(out.slice(start, start + 4), out.slice(start + 4, start + 8))
    }
  }
  assert.equal(states.size, 4)
})
