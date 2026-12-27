import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { openUtx, type UtxPackage } from 'utx-engine'
import { current, fresh } from '../../src/sets/index.ts'
import { openTargets } from '../../src/targets/index.ts'
import { filename, paths } from '../../src/targets/profile.ts'
import { states, targetDefaults, untouchedTargets } from '../../src/targets/settings.ts'
import { forFile, previewMaterial } from '../../src/theme/index.ts'
import { openShared } from '../../src/theme/package.ts'
import { layers, layerKey, wantsGauges, wantsTheme } from '../../src/theme/plan.ts'
import { themeDefaults, themePresets } from '../../src/theme/settings.ts'

const digest = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const start = current(fresh())
const moon = { ...themeDefaults, preset: 'moon' as const }
const targets = { ...untouchedTargets, target: { ...targetDefaults.target, symbol: 'chevrons' as const } }
const both = { ...start, targetsEnabled: true, targets, themeEnabled: true, theme: moon }
const uiChrome = forFile('targets')
const checks = uiChrome.filter(m => m.group === 'controls')

function untouched(input: Buffer, bytes: Uint8Array, pkg: UtxPackage, editable: string[]) {
  const spans = editable.flatMap(name => pkg.texture(name).levels).sort((a, b) => a.offset - b.offset)
  assert.equal(bytes.length, input.length)
  let end = 0
  for (const { offset, length } of spans) {
    assert(offset >= end)
    assert(input.subarray(end, offset).equals(bytes.subarray(end, offset)), 'Unexpected change before ' + offset)
    end = offset + length
  }
  assert(input.subarray(end).equals(bytes.subarray(end)))
}

test('L2UI plans independent ownership of checkbox states and indicator symbols', () => {
  assert.equal(checks.length, 4)
  assert(checks.every(m => m.group === 'controls' && m.path.startsWith('Control.CheckBox')))
  assert(!wantsGauges('targets', { ...both, barsEnabled: true }))
  const tips = uiChrome.filter(m => m.group === 'windows')
  assert.equal(tips.length, 10)
  assert(tips.every(m => m.path.startsWith('ToolTip.')))
  const onlyIcons = { ...both, theme: { ...moon, groups: { ...moon.groups, controls: false, windows: false } } }
  assert(!wantsTheme('targets', onlyIcons))
  assert.equal(layers('targets', onlyIcons, true).theme, null)
  assert.equal(layers('targets', { ...both, targets: targetDefaults }, true).targets, undefined)
  assert.equal(layers('targets', { ...both, targets: untouchedTargets }, false).targets, undefined)
  const key = (set: typeof start) => layerKey('targets', layers('targets', set, true))
  assert.notEqual(key(both), key(onlyIcons))
  assert.notEqual(key(both), key({ ...both, targetsEnabled: false }))
  const opacity = { ...moon.styles.moon.opacity, radar: 7 }
  const styles = { ...moon.styles, moon: { ...moon.styles.moon, opacity } }
  assert.equal(key(both), key({ ...both, theme: { ...moon, styles } }))
})

for (const folder of ['Scryde-stock', 'Scryde']) {
  test('L2UI: shared output and independent rollback from ' + folder, async () => {
    const path = 'fixtures/local/' + folder + '/SysTextures/' + filename
    const bytes = await readFile(path)
    const hash = digest(bytes)
    const base = openShared('targets', bytes)
    const original = openTargets(bytes)
    const plan = (set: typeof start) => layers('targets', set, base.standard, base.skin)
    assert.equal(base.fill, undefined)
    assert.throws(() => base.build({ gauges: start.bars, theme: null }))
    const iconOnly = base.build(plan({ ...both, themeEnabled: false }))
    assert.equal(digest(iconOnly), digest(await original.build(targets)))
    untouched(bytes, iconOnly, base.pkg, [paths.target])
    for (const group of ['controls', 'windows'] as const) {
      const theme = { ...moon, groups: { ...moon.groups, controls: group === 'controls', windows: group === 'windows' } }
      const result = base.build(plan({ ...both, theme, targetsEnabled: false }))
      untouched(bytes, result, base.pkg, uiChrome.filter(m => m.group === group).map(m => m.path))
      assert.notEqual(digest(result), hash)
    }
    const chrome = uiChrome.map(m => m.path)
    for (const preset of themePresets) {
      const theme = { ...moon, preset }
      const themed = base.build(plan({ ...both, theme, targetsEnabled: false }))
      untouched(bytes, themed, base.pkg, chrome)
      const edit = plan({ ...both, theme })
      const combined = base.build(edit)
      untouched(bytes, combined, base.pkg, [paths.target, ...chrome])
      const result = openUtx(filename, combined)
      for (const state of states) {
        assert.deepEqual(result.pixels(paths[state]).rgba, original.preview(targets, state), preset + ': ' + state)
      }
      for (const m of uiChrome) {
        assert.deepEqual(result.pixels(m.path).rgba, previewMaterial(m, theme), preset + ': ' + m.path)
        const { offset, length } = result.texture(m.path).levels[0]!
        assert.deepEqual(combined.subarray(offset, offset + length), themed.subarray(offset, offset + length))
      }
      assert.equal(digest(openShared('targets', combined).build(edit)), digest(combined))
    }
    assert.equal(digest(base.build(plan(start))), hash)
    assert.equal(digest(bytes), hash)
    assert.equal(digest(await readFile(path)), hash)
  })
}
