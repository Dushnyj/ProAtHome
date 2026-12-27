import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { extraProfiles } from '../../src/theme/extra-profile.ts'
import { forFile, matchLevels, previewMaterial } from '../../src/theme/index.ts'
import { openOlympiad } from '../../src/theme/olympiad.ts'
import { themeDefaults, themePresets } from '../../src/theme/settings.ts'
import { arenas, results } from '../../src/theme/olympiad-paint.ts'

const stock = 'fixtures/local/Scryde-stock/SysTextures/ui.ugx'
const prior = 'fixtures/local/Scryde-theme/SysTextures/ui.ugx'
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const base = { gauges: null, theme: themeDefaults }
const moon = { ...themeDefaults, preset: 'moon' as const }
const original = extraProfiles.olympiad.originalHash

// Absolute payload-only bounds verified independently against the two
// exported DDS files and the GFx export directory in the Scryde analysis.
const limits = [[96_896_408, 97_595_496], [97_621_440, 99_019_600]] as const
function unchanged(input: Buffer, output: Uint8Array) {
  assert.equal(input.length, output.length)
  let cursor = 0
  for (const [from, to] of limits) {
    assert(input.subarray(cursor, from).equals(output.subarray(cursor, from)))
    cursor = to
  }
  assert(input.subarray(cursor).equals(output.subarray(cursor)))
}

test('Olympiad: only the two DDS payloads can differ; reject an unknown carrier or header', async () => {
  const clean = await readFile(stock)
  const source = await openOlympiad(clean)
  assert(source.standard)
  assert.equal(digest(clean), original)
  assert.equal(source.skin.size, 0)
  assert.equal(source.pkg.textures.length, 2)
  assert.throws(() => source.pkg.texture('IME'))
  assert.throws(() => source.pkg.pixels('olympiadArenaListWnd'))
  for (const [i, t] of source.pkg.textures.entries()) {
    assert.equal(t.levels.length, 11 + i)
    assert.equal(t.levels[0]!.offset, limits[i]![0])
    const last = t.levels.at(-1)!
    assert.deepEqual([last.width, last.height, last.length], [1, 1, 16])
    assert.equal(last.offset + last.length, limits[i]![1])
  }
  const style = moon.styles.moon
  const clear = { ...moon, styles: { ...moon.styles, moon: {
    ...style, opacity: { ...style.opacity, panel: 0 },
  } } }
  for (const m of forFile('olympiad')) {
    const transparent = previewMaterial(m, clear)
    const alpha = (x: number, y: number) => transparent[4 * (y * m.width + x) + 3]!
    assert.equal(alpha(60, 120), 0, 'Body is transparent')
    assert(alpha(7, 120) >= 204, 'Frame remains visible')
    const [x, y] = (m.path === arenas.path ? arenas : results).normal
    assert(alpha(x + 62, y + 11) > 160, 'Controls remain visible')
  }
  await assert.rejects(openOlympiad(clean.subarray(1)))
  for (const pos of [0, 40, 1024, limits[0][0] - 128, limits[1][0] - 100, limits[0][1] + 30, clean.length - 1]) {
    clean[pos] = clean[pos]! ^ 1
    await assert.rejects(openOlympiad(clean), 'Unexpectedly accepted changed carrier at ' + pos)
    clean[pos] = clean[pos]! ^ 1
  }
  const last = source.pkg.texture(arenas.path).levels.at(-1)!
  clean[last.offset] = clean[last.offset]! ^ 1
  const lower = await openOlympiad(clean)
  assert.deepEqual([...lower.skin.keys()], [arenas.path])
  assert(!matchLevels(forFile('olympiad').find(m => m.path === arenas.path)!, themeDefaults, lower.mips))
  assert.equal(digest(lower.build(base)), original)
  assert.equal(digest(source.build(base)), original)
  assert.equal(digest(await readFile(stock)), original)
})

test('Olympiad: seven presets, all 23 reopened mip levels, stock versus real backup and fixed side rails', async () => {
  const input = await readFile(prior)
  const before = digest(input)
  const pkg = await openOlympiad(input)
  assert.equal(pkg.skin.size, 2)
  assert(!pkg.standard)
  assert.equal(digest(pkg.build({ gauges: null, theme: null })), before)
  assert.equal(digest(pkg.build({ gauges: null, theme: {
    ...moon, groups: { ...moon.groups, olympiad: false },
  } })), before)
  const distinct = new Set<string>()
  for (const preset of themePresets) {
    const theme = { ...themeDefaults, preset }
    const output = pkg.build({ gauges: null, theme })
    unchanged(input, output)
    distinct.add(digest(output))
    const result = await openOlympiad(output)
    assert.equal(result.standard, preset === 'standard')
    for (const m of forFile('olympiad')) {
      assert(matchLevels(m, theme, result.mips), preset + ': ' + m.path)
      const rgba = result.pkg.pixels(m.path).rgba
      assert.deepEqual(rgba, previewMaterial(m, theme))
      if (preset === 'standard') continue
      const shape = m.path === arenas.path ? arenas : results
      for (let y = 48; y < shape.end; y++) {
        const a = 4 * (y * m.width + 7), b = 4 * (y * m.width + shape.line)
        assert(rgba[a + 3]! >= 204 && rgba[b + 3]! >= 204)
        for (let c = 0; c < 3; c++) assert(Math.abs(rgba[a + c]! - rgba[b + c]!) <= 9,
          preset + ' ' + m.path + ': asymmetric frame at ' + y)
      }
    }
    assert.equal(digest(result.build(base)), original)
  }
  assert.equal(distinct.size, themePresets.length)
  assert.equal(digest(input), before)
  assert.equal(digest(await readFile(prior)), before)
})
