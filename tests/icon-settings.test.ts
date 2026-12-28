import assert from 'node:assert/strict'
import test from 'node:test'
import { highlightDefaults } from '../src/highlight/settings.ts'
import { markerDefaults } from '../src/marker/settings.ts'
import { themeDefaults } from '../src/theme/settings.ts'
import { snapshotOf } from '../src/deploy/journal.ts'
import {
  create, current, duplicate, editTargets, exportSet, fresh, importSet, MAX_SET_BYTES,
  parseSnapshot, recover, restore, snapshot,
} from '../src/sets/index.ts'
import { parseLibrary, version as setVersion } from '../src/sets/library.ts'
import { readLibraryRow } from '../src/sets/store.ts'
import { barsDefaults } from '../src/bars/settings.ts'
import {
  parseTargets, standardIndicator, states, symbols, targetDefaults, untouchedIndicator, untouchedTargets,
  type Indicator, type TargetSettings,
} from '../src/targets/settings.ts'

// Different RGBA planes with only one non-transparent pixel, including the last one.
function pixels(i: number) {
  const rgba = Buffer.alloc(32 * 32 * 4)
  rgba.set([0, 100, 255, 1], i * 4)
  return rgba.toString('base64')
}

test('fresh sets preserve each incoming icon; explicitly selecting stock is a different instruction', () => {
  const start = fresh()
  assert.deepEqual(current(start).targets, untouchedTargets)
  assert.deepEqual(current(create(start, 'Новый')).targets, untouchedTargets)
  for (const state of states) {
    const stock = targetDefaults[state], skip = untouchedTargets[state]
    assert(standardIndicator({ ...stock, custom: pixels(0) }))
    assert(untouchedIndicator({ ...skip, custom: pixels(0) }))
    assert(!standardIndicator(skip))
    assert(!untouchedIndicator(stock))
    for (const patch of [{ visible: false }, { color: '#113355' }, { size: 15 }, { opacity: 90 }, { stroke: 1 }]) {
      assert(!standardIndicator({ ...stock, ...patch }))
      assert(!untouchedIndicator({ ...skip, ...patch }))
    }
    for (const symbol of symbols) {
      const icon = { ...stock, symbol, custom: pixels(1023) }
      const targets = parseTargets({ ...untouchedTargets, [state]: icon })
      assert.deepEqual(targets[state], icon)
      assert.equal(standardIndicator(targets[state]), symbol === 'standard')
      assert.equal(untouchedIndicator(targets[state]), symbol === 'unchanged')
      for (const other of states) if (other !== state) assert(untouchedIndicator(targets[other]))
    }
  }
})

test('custom icons accept only canonical, visible 32×32 RGBA even when a different preset is active', () => {
  const valid = pixels(1023)
  assert(valid.endsWith('Q=='))
  const blank = Buffer.alloc(4096, 0)
  blank[0] = 255 // hidden color does not make the sprite visible
  for (const custom of [blank.toString('base64'), Buffer.alloc(4095, 255).toString('base64'),
    Buffer.alloc(4097, 255).toString('base64'), 'data:image/png;base64,' + valid, valid.slice(0, -2),
    valid.slice(0, -3) + 'R==', valid.slice(1) + '\n', '_' + valid.slice(1), '', {}, 0, true, undefined]) {
    for (const symbol of ['custom', 'unchanged', 'standard', 'crystal']) {
      const attack = { ...targetDefaults.attack, symbol, custom }
      assert.throws(() => parseTargets({ ...targetDefaults, attack }), /attack\.custom/)
    }
  }
  for (const symbol of ['custom', 'other', 'Custom', null, [], {}, false, '__proto__', 'constructor']) {
    assert.throws(() => parseTargets({ ...targetDefaults, normal: { ...targetDefaults.normal, symbol } }))
  }
  const unexpected = { ...targetDefaults.attack, [Symbol('extra')]: true }
  assert.throws(() => parseTargets({ ...targetDefaults, attack: unexpected }))
})

test('three independent icons persist in history, portable v5 sets and deployed snapshots within size limits', () => {
  const targets: TargetSettings = {
    normal: { ...untouchedTargets.normal, custom: pixels(0) },
    target: { ...targetDefaults.target, symbol: 'custom', custom: pixels(16), stroke: 1 },
    attack: { ...targetDefaults.attack, symbol: 'reticle', custom: pixels(1023), color: '#123456' },
  }
  const library = editTargets(fresh(), targets, true)
  const item = current(library)
  const portable = exportSet(item)
  assert.equal(JSON.parse(portable).version, setVersion)
  assert(Buffer.byteLength(portable) < MAX_SET_BYTES)
  const saved = snapshot(item)
  assert.equal(saved.version, setVersion)
  assert.deepEqual(parseSnapshot(snapshotOf(saved)), saved)
  for (const copy of [duplicate(library, item.id), importSet(fresh(), portable), recover(fresh(), saved)]) {
    assert.deepEqual(current(copy).targets, targets)
    assert(current(copy).targetsEnabled)
  }
  const changed = editTargets(library, { ...targets, target: { ...targets.target, custom: pixels(2) } })
  assert.notEqual(changed, library)
  const next = editTargets(changed, { ...current(changed).targets, target: { ...current(changed).targets.target, symbol: 'star' } })
  const loaded = parseLibrary(structuredClone(next))
  assert.equal(current(loaded).targets.target.custom, pixels(2))
  assert.deepEqual(current(restore(loaded, item.id, 0)).targets, current(changed).targets)
  assert.deepEqual(current(restore(loaded, item.id, 1)).targets, targets)
})

function legacy({ symbol: _symbol, custom: _custom, ...fields }: Indicator) {
  return { ...fields, glow: 0 }
}
const old = {
  normal: legacy(targetDefaults.normal), target: legacy(targetDefaults.target), attack: legacy(targetDefaults.attack),
}

test('v3 files, journal snapshots and schema 4 rows including history migrate once without changing enabled or edited layouts', () => {
  const item = current(fresh())
  const { id, name, settings, enabled, updated } = item
  const common = { settings, enabled, targets: old, targetsEnabled: true }
  const edited = { ...common, targetsEnabled: false, targets: { ...old, attack: { ...old.attack, strokeColor: '#112233' } } }
  const clean = { ...common, targetsEnabled: false }
  const config = { ...common, targets: targetDefaults }
  const stored = { version: 3, id, name, ...common }
  assert.deepEqual(parseSnapshot(stored), { ...stored, ...config, version: setVersion, bars: barsDefaults, barsEnabled: false, theme: themeDefaults, themeEnabled: false,
    marker: markerDefaults, markerEnabled: false, highlights: highlightDefaults, highlightsEnabled: false, skillIcons: { skills: [], talents: [] }, skillIconsEnabled: false, macros: { slots: [] }, macrosEnabled: false, triggers: [], triggersEnabled: false,
    systemMessages: { preset: 'standard' }, systemMessagesEnabled: false })
  const file = { format: 'pro-at-home/set', version: 3, name, ...common }
  const imported = current(importSet(fresh(), JSON.stringify(file)))
  assert.deepEqual(imported.targets, targetDefaults)
  assert(imported.targetsEnabled)
  assert.deepEqual(current(importSet(fresh(), JSON.stringify({ ...file, ...clean }))).targets, untouchedTargets)
  const history = [{ at: updated, ...edited }, { at: updated, ...clean }]
  const row = { schema: 4, revision: 'old', library: { active: id, sets: [{ id, name, updated, ...common, history }] } }
  const before = structuredClone(row)
  const writes: string[] = []
  const next = readLibraryRow(row, key => writes.push(key))
  assert.deepEqual(row, before)
  assert.deepEqual(writes, ['library'])
  assert.equal(next.schema, setVersion + 1)
  assert.notEqual(next.revision, row.revision)
  assert.deepEqual(current(next.library).targets, targetDefaults)
  assert.deepEqual(current(next.library).history[0]?.targets.attack, { ...targetDefaults.attack, strokeColor: '#112233' })
  assert.deepEqual(current(next.library).history[1]?.targets, untouchedTargets)
  const noWrite = () => assert.fail('Unexpected write')
  assert.deepEqual(readLibraryRow(structuredClone(next), noWrite), next)
  assert.throws(() => readLibraryRow({ ...row, schema: 5 }, noWrite))
  assert.throws(() => readLibraryRow({ ...next, schema: 4 }, noWrite))
  assert.throws(() => parseSnapshot({ ...stored, version: 4 }))
  assert.throws(() => parseSnapshot({ ...stored, targets: targetDefaults }))
  assert.throws(() => importSet(fresh(), JSON.stringify({ ...file, version: 4 })))
  assert.throws(() => importSet(fresh(), JSON.stringify({ ...file, targets: targetDefaults })))
})

test('v4 custom images, unused colors, visibility, history and cooldown glow survive removal of target glow', () => {
  const { id, name, updated, settings } = current(fresh())
  const targets: TargetSettings = {
    normal: { ...targetDefaults.normal, symbol: 'custom', custom: pixels(5), opacity: 77, stroke: 2 },
    target: { ...targetDefaults.target, symbol: 'star', visible: false, custom: pixels(32), color: '#BB3344' },
    attack: { ...untouchedTargets.attack, strokeColor: '#44CD00' },
  }
  const before = {
    normal: { ...targets.normal, glow: 0 },
    target: { ...targets.target, glow: 100 },
    attack: { ...targets.attack, glow: 25 },
  }
  const config = { enabled: true, settings: { ...settings, finish: 'glow', intensity: 47 }, targetsEnabled: true, targets: before }
  const portable = { format: 'pro-at-home/set', version: 4, name, ...config }
  const saved = { version: 4, id, name, ...config }
  const previous = { ...config, targetsEnabled: false, targets: { ...before, normal: { ...before.normal, symbol: 'crystal' } } }
  const row = { schema: 5, revision: 'previous', library: { active: id, sets: [{
    id, name, updated, ...config, history: [{ at: updated, ...previous }],
  }] } }
  const unmodified = structuredClone(row)
  const writes: string[] = []
  const next = readLibraryRow(row, key => writes.push(key))
  assert.deepEqual(row, unmodified)
  assert.deepEqual(writes, ['library'])
  assert.equal(next.schema, setVersion + 1)
  assert.notEqual(next.revision, row.revision)
  const read = parseSnapshot(saved)
  assert.equal(read.version, setVersion)
  assert.deepEqual(read.targets, targets)
  for (const lib of [next.library, importSet(fresh(), JSON.stringify(portable)), recover(fresh(), saved)]) {
    const item = current(lib)
    assert.deepEqual(item.settings, config.settings)
    assert.equal(item.enabled, true)
    assert.deepEqual(item.targets, targets)
    assert.equal(item.targetsEnabled, true)
    const exported = JSON.parse(exportSet(item)).targets
    for (const state of states) assert(!Object.hasOwn(exported[state], 'glow'))
  }
  const restored = current(restore(next.library, id, 0))
  assert.deepEqual(restored.targets, { ...targets, normal: { ...targets.normal, symbol: 'crystal' } })
  assert(!restored.targetsEnabled)
  assert.deepEqual(readLibraryRow(structuredClone(next), () => assert.fail('Unexpected write')), next)
})

test('legacy schemas require valid glow and original symbols; v5 rejects glow and adds five presets', () => {
  const { id, name, settings, enabled, updated } = current(fresh())
  const custom = pixels(15)
  const legacyIcons = {
    normal: { ...targetDefaults.normal, glow: 100, symbol: 'custom', custom },
    target: { ...targetDefaults.target, glow: 15 },
    attack: { ...untouchedTargets.attack, glow: 0 },
  }
  const original = { ...old, normal: { ...old.normal, glow: 100, size: 14 } }
  assert.deepEqual(parseTargets(original, 3).normal, { ...targetDefaults.normal, size: 14 })
  for (const version of [3, 4] as const) {
    const source = version === 3 ? original : legacyIcons
    const values = { settings, enabled, targetsEnabled: false, targets: source }
    const config = { version, name, ...values }
    assert.equal(parseSnapshot({ ...config, id }).targets.normal.symbol, version === 3 ? 'standard' : 'custom')
    for (const glow of [null, -1, 101, 2.5, '5', undefined, true, NaN, Infinity]) {
      const targets = { ...source, normal: { ...source.normal, glow } }
      assert.throws(() => parseTargets(targets, version), /normal\.glow/)
      assert.throws(() => parseSnapshot({ ...config, id, targets }))
      assert.throws(() => importSet(fresh(), JSON.stringify({ ...config, format: 'pro-at-home/set', targets })))
      const history = [{ at: updated, ...values, targets }]
      const library = { active: id, sets: [{ id, name, ...values, history, updated }] }
      assert.throws(() => readLibraryRow({ schema: version + 1, revision: 'old', library }, () => assert.fail('Unexpected write')))
    }
    const { glow: _removed, ...incomplete } = source.normal
    assert.throws(() => parseTargets({ ...source, normal: incomplete }, version))
  }
  for (const symbol of ['wing', 'crown', 'flame', 'shield', 'skull'] as const) {
    const item = current(editTargets(fresh(), { ...untouchedTargets, attack: { ...targetDefaults.attack, symbol } }, true))
    assert.equal(current(importSet(fresh(), exportSet(item))).targets.attack.symbol, symbol)
    assert.throws(() => parseTargets({ ...legacyIcons, attack: { ...legacyIcons.attack, symbol } }, 4))
  }
  for (const state of states) {
    assert.throws(() => parseTargets({ ...targetDefaults, [state]: { ...targetDefaults[state], glow: 0 } }))
  }
  assert.throws(() => parseSnapshot({ version: 5, id, name, settings, enabled, targetsEnabled: false, targets: legacyIcons }))
})
