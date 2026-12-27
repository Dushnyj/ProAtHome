import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { openUtx } from 'utx-engine'
import { current, fresh } from '../../src/sets/index.ts'
import { openShared } from '../../src/theme/package.ts'
import { extraProfiles } from '../../src/theme/extra-profile.ts'
import { themeDefaults, themePresets, themeGroups, scrydeGroups, type ThemeGroup } from '../../src/theme/settings.ts'
import { layers, wantsGauges, wantsTheme } from '../../src/theme/plan.ts'
import { forFile, previewMaterial } from '../../src/theme/index.ts'

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const start = current(fresh())
const moon = { ...themeDefaults, preset: 'moon' as const }
function only(group: ThemeGroup) {
  const groups = { ...moon.groups }
  for (const key of themeGroups) groups[key] = key === group
  return { ...start, themeEnabled: true, theme: { ...moon, groups } }
}

test('Each Scryde selector owns only its declared packages, including independent UGX and Exchange', () => {
  const scope = {
    community: ['community', 'vitality'], achievements: ['community'], services: ['tabs', 'vitality'],
    exchange: ['vitality'], special: ['chat', 'vitality'], olympiad: ['olympiad'],
  }
  for (const group of scrydeGroups) {
    const set = only(group)
    const files = (['bars', 'chat', 'targets', 'community', 'tabs', 'vitality', 'olympiad'] as const)
      .filter(id => wantsTheme(id, set))
    assert.deepEqual(files, scope[group])
    for (const file of ['tabs', 'community', 'olympiad'] as const)
      assert(!wantsGauges(file, { ...set, barsEnabled: true }))
  }
})

for (const id of ['community', 'tabs'] as const) {
  const { filename, originalHash } = extraProfiles[id]
  const read = (root: string) => readFile('fixtures/local/' + root + '/SysTextures/' + filename)
  test(filename + ': clean and modded inputs, previews, exact native restoration and unrelated bytes', async () => {
    const source = await read('Scryde-stock')
    assert.equal(hash(source), originalHash)
    const stock = openShared(id, source)
    assert.equal(stock.skin.size, 0)
    const prior = await read('Scryde'), before = hash(prior)
    const old = openShared(id, prior)
    assert(old.skin.size > 0)
    assert.throws(() => openShared(id, prior.subarray(1)))
    assert.throws(() => old.build({ theme: null, gauges: start.bars }))
    assert.throws(() => old.build({ theme: null, gauges: null, targets: start.targets }))
    assert.equal(hash(old.build({ theme: null, gauges: null })), before)
    const signatures = new Set<string>()
    const owned = forFile(id)
    const ranges = owned.flatMap(m => old.pkg.texture(m.path).levels).sort((a, b) => a.offset - b.offset)
    for (const preset of themePresets) {
      const theme = { ...themeDefaults, preset }
      const edit = { theme, gauges: null }
      const output = old.build(edit)
      assert.equal(output.length, prior.length)
      assert.equal(hash(output), hash(stock.build(edit)), preset + ' must not retain old ornaments')
      signatures.add(hash(output))
      let cursor = 0
      for (const { offset, length } of ranges) {
        assert(cursor <= offset)
        assert(prior.subarray(cursor, offset).equals(output.subarray(cursor, offset)))
        cursor = offset + length
      }
      assert(prior.subarray(cursor).equals(output.subarray(cursor)))
      const pkg = openUtx(filename, output)
      for (const m of owned) assert.deepEqual(pkg.pixels(m.path).rgba, previewMaterial(m, theme), m.path)
      if (preset === 'standard') assert.equal(hash(output), originalHash)
    }
    assert.equal(signatures.size, themePresets.length)
    for (const group of new Set(owned.map(m => m.group))) {
      const set = only(group)
      const result = openUtx(filename, old.build(layers(id, set, old.standard, old.skin)))
      for (const m of owned)
        assert.deepEqual(result.pixels(m.path).rgba, m.group === group ? previewMaterial(m, moon) :
          old.pkg.pixels(m.path).rgba, m.path)
    }
    assert.equal(hash(prior), before)
    assert.equal(hash(await read('Scryde')), before)
    assert.equal(hash(await read('Scryde-stock')), originalHash)
  })
}
