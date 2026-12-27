import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openUtx, type UtxPackage } from 'utx-engine'
import { readLevel, writeLevel } from 'utx-engine/native'
import { filename as barsFile, strips } from '../../src/bars/profile.ts'
import { demoBars } from '../../src/bars/index.ts'
import { barsDefaults } from '../../src/bars/settings.ts'
import { demoVitality, filename as patchFile } from '../../src/bars/vitality.ts'
import { vitalityTiles } from '../../src/bars/vitality-render.ts'
import { current, fresh, type Snapshot } from '../../src/sets/index.ts'
import { filename as chatFile } from '../../src/theme/chat-profile.ts'
import { forFile, matchLevels, previewMaterial } from '../../src/theme/index.ts'
import { native, type Material } from '../../src/theme/materials.ts'
import { openShared } from '../../src/theme/package.ts'
import { layerKey, layers, wantsGauges, wantsTheme } from '../../src/theme/plan.ts'
import { themeDefaults, themePresets } from '../../src/theme/settings.ts'

const start: Snapshot = current(fresh())
const bars = structuredClone(barsDefaults)
bars.main.hp.color = '#486BD9'
bars.vitality.color = '#A25DE1'
const moon = { ...themeDefaults, preset: 'moon' } as const
const radar = { ...moon, groups: {
  windows: false, controls: false, radar: true, shortcuts: false, inventory: false, hud: false,
  community: false, services: false, exchange: false, achievements: false, olympiad: false, special: false,
} }
const both = { ...start, barsEnabled: true, bars, themeEnabled: true, theme: moon }
const off = { gauges: null, theme: null }
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

// Use absolute level boundaries from the SDK, not offsets in the preview atlas.
function outside(input: Buffer, output: Uint8Array, pkg: UtxPackage, paths: string[]) {
  const ranges = paths.flatMap(p => pkg.texture(p).levels).sort((a, b) => a.offset - b.offset)
  assert.equal(output.length, input.length)
  let end = 0
  for (const { offset, length } of ranges) {
    assert(offset >= end)
    assert(input.subarray(end, offset).equals(output.subarray(end, offset)), 'Unexpected change before ' + offset)
    end = offset + length
  }
  assert(input.subarray(end).equals(output.subarray(end)))
}

test('Apply always combines the complete active set, ignoring dormant palettes', () => {
  const draft = { ...both, theme: { ...moon, preset: 'arcana' as const } }
  for (const file of ['bars', 'vitality'] as const) {
    const plan = (s: Snapshot) => layers(file, s, true)
    assert.deepEqual(plan(draft), { gauges: draft.bars, theme: draft.theme })
    assert.deepEqual(plan({ ...draft, barsEnabled: false }), { gauges: null, theme: draft.theme })
    assert.deepEqual(plan({ ...draft, themeEnabled: false }), { gauges: draft.bars, theme: null })
    const { styles } = draft.theme
    const untouched = { ...styles.moon, colors: { ...styles.moon.colors, panel: '#ABC123' } }
    const dormant = { ...draft, theme: { ...draft.theme, styles: { ...styles, moon: untouched } } }
    assert.equal(layerKey(file, plan(dormant)), layerKey(file, plan(draft)))
  }
  const lifeOnly = { ...both, bars: { ...barsDefaults, vitality: bars.vitality } }
  assert(!wantsGauges('bars', lifeOnly) && wantsGauges('vitality', lifeOnly))
  assert(wantsGauges('bars', { ...both, bars: barsDefaults }))
  assert(!wantsGauges('vitality', { ...both, bars: barsDefaults }))
})

test('GroupBox: detect a lower-level-only edit and regenerate the whole chain from clean stock', async () => {
  const input = await readFile('fixtures/local/Scryde/SysTextures/' + barsFile)
  const clean = openShared('bars', input).build({ gauges: null, theme: themeDefaults })
  const pkg = openUtx(barsFile, clean)
  const changed = Buffer.from(clean)
  const backgrounds = forFile('bars').filter(m => m.path.startsWith('GroupBox.') && m.mips?.length)
  assert.equal(backgrounds.length, 3)
  for (const m of backgrounds) {
    const last = pkg.texture(m.path).levels[3]!
    const modified = native(m, 3)
    modified[0] = modified[0]! ^ 0xff
    writeLevel(barsFile, changed, last.offset, modified)
  }
  const edited = openShared('bars', changed)
  for (const m of backgrounds) assert(!matchLevels(m, themeDefaults, edited.mips))
  assert.deepEqual([...edited.skin.keys()], backgrounds.map(m => m.path))
  const restore = layers('bars', { ...start, themeEnabled: true }, edited.standard, edited.skin)
  assert.deepEqual(restore, { gauges: null, theme: themeDefaults })
  assert.equal(digest(edited.build(restore)), digest(clean))
  const custom = { gauges: null, theme: moon }
  const expected = openShared('bars', clean).build(custom)
  const actual = edited.build(custom)
  assert.equal(digest(actual), digest(expected))
  for (const m of backgrounds) {
    const levels = pkg.texture(m.path).levels
    assert(levels.slice(1).some(({ offset, length }, i) =>
      !Buffer.from(readLevel(barsFile, actual, offset, length)).equals(native(m, i + 1))), m.path)
  }
})

for (const file of ['bars', 'vitality', 'chat'] as const) {
  const name = file === 'bars' ? barsFile : file === 'chat' ? chatFile : patchFile
  const path = 'fixtures/local/Scryde/SysTextures/' + name
  test(name + ': stock resets native levels on a modified fixture, but disabling retains the actual backup', async () => {
    const input = await readFile(path), hash = digest(input)
    const base = openShared(file, input)
    const entries = forFile(file)
    assert(base.skin.size > 0)
    const decide = (theme = themeDefaults) => layers(file, { ...start, themeEnabled: true, theme }, base.standard, base.skin)
    const active = decide()
    assert.deepEqual(active, { gauges: null, theme: themeDefaults })
    const stock = base.build(active)
    outside(input, stock, base.pkg, entries.map(m => m.path))
    for (const m of entries) {
      for (const [i, { offset, length }] of base.pkg.texture(m.path).levels.entries()) {
        assert.deepEqual(readLevel(name, stock, offset, length), native(m, i), m.path + ':' + i)
      }
    }
    assert.deepEqual(layers(file, { ...start, themeEnabled: true }, true, new Map()), off)
    assert.equal(digest(base.build(off)), hash)
    assert.equal(digest(input), hash)
  })

  test(name + ': all seven presets match decoded previews from clean and modified clients', async () => {
    const input = await readFile(path), hash = digest(input)
    const base = openShared(file, input), entries = forFile(file)
    const stockPath = 'fixtures/local/Scryde-stock/SysTextures/' + name
    const source = await readFile(stockPath), original = digest(source)
    const stock = openShared(file, source)
    assert.equal(stock.skin.size, 0)
    const paths = entries.map(m => m.path)
    const fingerprints = new Set<string>()
    for (const preset of themePresets) {
      const theme = { ...themeDefaults, preset }
      const set = { ...start, themeEnabled: true, theme }
      const bytes = base.build(layers(file, set, base.standard, base.skin))
      outside(input, bytes, base.pkg, paths)
      const saved = openShared(file, bytes)
      const result = saved.pkg
      const fromStock = stock.build(layers(file, set, stock.standard, stock.skin))
      outside(source, fromStock, stock.pkg, paths)
      const cleanResult = openUtx(name, fromStock)
      if (preset === 'standard') assert.equal(digest(fromStock), original)
      for (const m of entries) {
        assert(matchLevels(m, theme, saved.mips), preset + ': mip chain ' + m.path)
        const preview = previewMaterial(m, theme)
        assert.deepEqual(result.pixels(m.path).rgba, preview, preset + ': backup ' + m.path)
        assert.deepEqual(cleanResult.pixels(m.path).rgba, preview, preset + ': stock ' + m.path)
      }
      const sum = digest(bytes)
      assert.notEqual(sum, hash)
      assert(!fingerprints.has(sum), name + ' duplicate preset: ' + preset)
      fingerprints.add(sum)
    }
    assert.equal(digest(input), hash)
    assert.equal(digest(source), original)
    assert.equal(digest(await readFile(path)), hash)
    assert.equal(digest(await readFile(stockPath)), original)
  })

  if (file === 'chat') {
    test(name + ': chat and controls use independent groups with no gauge writer', async () => {
      const input = await readFile(path)
      const base = openShared(file, input)
      assert(!wantsGauges('chat', both))
      assert(!wantsTheme('chat', { ...both, theme: radar }))
      assert.deepEqual(layers(file, { ...both, theme: radar }, false, base.skin), off)
      assert.throws(() => base.build({ gauges: bars, theme: null }))
      assert.throws(() => openShared(file, input.subarray(1)))
      for (const group of ['windows', 'controls'] as const) {
        const theme = { ...moon, groups: { ...radar.groups, radar: false, [group]: true } }
        const edit = layers(file, { ...both, theme }, base.standard, base.skin)
        assert.equal(edit.gauges, null)
        const bytes = base.build(edit)
        const owned: Material[] = forFile(file).filter(m => m.group === group)
        assert(owned.length >= 4)
        outside(input, bytes, base.pkg, owned.map(m => m.path))
        const installed = openShared(file, bytes)
        for (const m of owned) assert.deepEqual(installed.pkg.pixels(m.path).rgba, previewMaterial(m, theme))
        assert.equal(digest(installed.build(edit)), digest(bytes))
      }
    })
    continue
  }
  test(name + ': restoring just the new group resets its own artwork, leaving other modified groups intact', async () => {
    const bytes = await readFile('fixtures/local/Scryde-stock/SysTextures/' + name)
    const clean = openShared(file, bytes)
    const group = file === 'bars' ? 'inventory' : 'community'
    const finish = file === 'bars' ? 'weight' : 'news'
    const owned = forFile(file).filter(m => m.finish === finish)
    assert.equal(owned.length, file === 'bars' ? 15 : 3)
    // Both installers in the fixtures may have left these new materials
    // untouched. Simulate an existing skin and a separate custom radar.
    const radarOnly = clean.build({ theme: radar, gauges: null })
    const mixed = Buffer.from(radarOnly)
    for (const m of owned) {
      const { offset } = clean.pkg.texture(m.path).levels[0]!
      writeLevel(name, mixed, offset, native(m).fill(0))
    }
    const base = openShared(file, mixed)
    const groups = { ...radar.groups, radar: false, [group]: true }
    const plan = (themeEnabled: boolean) => layers(file,
      { ...start, themeEnabled, theme: { ...themeDefaults, groups } }, base.standard, base.skin)
    assert.equal(digest(base.build(plan(false))), digest(mixed))
    const restored = base.build(plan(true))
    outside(mixed, restored, base.pkg, owned.map(m => m.path))
    assert.equal(digest(restored), digest(radarOnly))
  })

  test(name + ': radar alone, combined gauge build, then independent removal from the same backup', async () => {
    const input = await readFile(path), hash = digest(input)
    const base = openShared(file, input)
    const selected = forFile(file).filter(m => m.group === 'radar')
    assert(selected.length && selected.length < forFile(file).length)
    const paths = selected.map(m => m.path)
    const gauges = file === 'bars' ? strips : vitalityTiles.filter(t => t.writable)
    const expected = file === 'bars' ? demoBars(bars) : demoVitality(bars.vitality, base.fill)
    const set = { ...both, theme: radar }
    const render = (s: Snapshot) => {
      const edit = layers(file, s, base.standard, base.skin)
      const bytes = base.build(edit)
      const owned = [...(edit.theme ? paths : []), ...(edit.gauges ? gauges.map(g => g.path) : [])]
      outside(input, bytes, base.pkg, owned)
      const pkg = openUtx(name, bytes)
      if (edit.theme) for (const m of selected) {
        assert.deepEqual(pkg.pixels(m.path).rgba, previewMaterial(m, radar), m.path)
      }
      if (edit.gauges) for (const g of gauges) {
        const rgba = pkg.pixels(g.path).rgba
        assert.deepEqual(rgba, expected.subarray(g.offset, g.offset + rgba.length), g.path)
      }
      return digest(bytes)
    }
    assert(wantsTheme(file, set))
    const combined = render(set)
    const onlyRadar = render({ ...set, barsEnabled: false })
    const onlyBars = render({ ...set, themeEnabled: false })
    assert.equal(new Set([hash, combined, onlyRadar, onlyBars]).size, 4)
    assert.equal(render(start), hash)
    assert.equal(digest(input), hash)
  })
}
