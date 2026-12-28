import assert from 'node:assert/strict'
import test from 'node:test'
import { version as setVersion } from '../src/sets/library.ts'
import { highlightDefaults } from '../src/highlight/settings.ts'
import { markerDefaults } from '../src/marker/settings.ts'
import { themeDefaults } from '../src/theme/settings.ts'
import { barDefaults, barsDefaults, type Bar, type BarsSettings } from '../src/bars/settings.ts'
import {
  checkpoint, create, current, duplicate, edit, editBars, editTargets, exportSet, fresh, importSet,
  parseSnapshot, recover, restore, snapshot,
} from '../src/sets/index.ts'
import { readLibraryRow } from '../src/sets/store.ts'
import { snapshotOf } from '../src/deploy/journal.ts'

const colors: BarsSettings = {
  ...barsDefaults,
  vitality: { color: '#CC78A9', brightness: 112, opacity: 82, flat: true },
  linked: { ...barsDefaults.linked, compact: false },
  main: { ...barsDefaults.main, exp: { ...barsDefaults.main.exp, color: '#ABAABB', brightness: 109 } },
  party: { ...barsDefaults.party, hp: { ...barsDefaults.party.hp, color: '#FD4320' } },
  compact: { ...barsDefaults.compact, cp: { ...barsDefaults.compact.cp, flat: true } },
  pet: { ...barsDefaults.pet, mp: { ...barsDefaults.pet.mp, opacity: 24 } },
}

test('bar groups, including hidden independent colors, survive other mods, history and transfer', () => {
  const first = create(fresh(), 'Полоски')
  assert.equal(current(first).barsEnabled, false)
  assert.deepEqual(current(first).bars, barsDefaults)
  const raw = structuredClone(colors)
  let lib = editBars(first, raw, true)
  Object.assign(raw.compact.cp, { flat: false })
  const state = current(lib)
  assert.deepEqual(state.bars, colors)
  assert(Object.isFrozen(state.bars.linked) && Object.isFrozen(state.bars.party.hp))
  lib = edit(lib, state.settings, true)
  lib = editTargets(lib, state.targets, true)
  const active = current(lib)
  assert(active.barsEnabled && active.targetsEnabled && active.enabled)
  assert.deepEqual(active.bars, colors)
  assert.equal(editBars(lib, colors), lib)
  const applied = snapshot(active)
  const portable = exportSet(active)
  assert.equal(applied.version, setVersion)
  assert.equal(JSON.parse(portable).version, setVersion)
  assert.deepEqual(parseSnapshot(snapshotOf(applied)), applied)
  for (const copy of [duplicate(lib, active.id), importSet(lib, portable), recover(lib, applied)]) {
    const item = current(copy)
    assert.notEqual(item.id, active.id)
    assert.equal(item.history.length, 0)
    assert(item.barsEnabled && item.enabled && item.targetsEnabled)
    assert.deepEqual(item.bars, colors)
  }
  const off = editBars(lib, colors, false)
  assert(!current(off).barsEnabled)
  assert.deepEqual(current(off).bars, colors)
  assert.deepEqual(snapshot(current(restore(off, active.id, 0))), applied)
  assert.deepEqual(snapshot(current(restore(off, active.id, 3))), snapshot(current(first)))
})

test('bar gestures are specific to their resource, group and field', () => {
  let lib = editBars(fresh(), barsDefaults, true)
  const adjust = (group: 'main' | 'party', stat: 'hp' | 'mp', patch: Partial<Bar>) => {
    const { bars } = current(lib)
    lib = editBars(lib, { ...bars, [group]: { ...bars[group], [stat]: { ...bars[group][stat], ...patch } } })
    return current(lib).history.length
  }
  assert.equal(adjust('main', 'hp', { opacity: 0 }), 2)
  assert.equal(adjust('main', 'hp', { opacity: 88 }), 2)
  assert.equal(adjust('main', 'mp', { opacity: 80 }), 3)
  assert.equal(adjust('party', 'mp', { opacity: 77 }), 4)
  assert.equal(adjust('party', 'mp', { color: '#123456' }), 5)
  assert.equal(adjust('party', 'mp', { color: '#112233' }), 5)
  assert.equal(adjust('party', 'mp', { color: null }), 4)
  lib = checkpoint(lib)
  assert.equal(adjust('party', 'mp', { opacity: 80 }), 5)
})

test('v5 sets, journal snapshots and schema 6 browser rows acquire disabled bars exactly once', () => {
  const { id, name, settings, targets, updated } = current(fresh())
  const before = { settings, enabled: true, targets, targetsEnabled: true }
  const config = { ...before, targets: { ...targets, target: { ...targets.target, symbol: 'crown' } } }
  const old = { version: 5, name, ...config }
  const raw = { schema: 6, revision: 'previous', library: { active: id, sets: [{
    id, name, updated, ...config, history: [{ ...before, at: updated }],
  }] } }
  const untouched = structuredClone(raw)
  const writes: string[] = []
  const row = readLibraryRow(raw, key => writes.push(key))
  assert.notEqual(row.revision, raw.revision)
  assert.equal(row.schema, setVersion + 1)
  assert.deepEqual(writes, ['library'])
  assert.deepEqual(raw, untouched)
  assert.deepEqual(readLibraryRow(structuredClone(row), () => assert.fail('Unexpected write')), row)
  const portable = JSON.stringify({ ...old, format: 'pro-at-home/set' })
  for (const source of [row.library, importSet(fresh(), portable), recover(fresh(), { ...old, id })]) {
    const item = current(source)
    assert(!item.barsEnabled && item.enabled && item.targetsEnabled)
    assert.deepEqual(item.bars, barsDefaults)
    assert.deepEqual(item.targets, config.targets)
  }
  const previous = current(restore(row.library, id, 0))
  assert(!previous.barsEnabled)
  assert.deepEqual(previous.bars, barsDefaults)
  assert.deepEqual(previous.targets, targets)
})

test('v6 portable, journal and schema 7 browser history retain custom bars and default only vitality', () => {
  const { id, name, settings, targets, updated } = current(fresh())
  const { main, party, compact, pet, linked } = colors
  const prior = { settings, enabled: true, targets, targetsEnabled: false, barsEnabled: true,
    bars: { main, party, compact, pet, linked } }
  const previous = { ...prior, barsEnabled: false, bars: { ...prior.bars, main: barsDefaults.main } }
  const raw = { schema: 7, revision: 'v6', library: { active: id, sets: [{
    id, name, updated, ...prior, history: [{ ...previous, at: updated }],
  }] } }
  const original = structuredClone(raw)
  const writes: string[] = []
  const row = readLibraryRow(raw, key => writes.push(key))
  assert.equal(row.schema, setVersion + 1)
  assert.deepEqual(writes, ['library'])
  assert.deepEqual(raw, original)
  assert.deepEqual(readLibraryRow(structuredClone(row), () => assert.fail('Unexpected write')), row)
  const file = { format: 'pro-at-home/set', version: 6, name, ...prior }
  const journal = { version: 6, name, id, ...prior }
  const expected = { ...colors, vitality: barDefaults }
  for (const lib of [row.library, importSet(fresh(), JSON.stringify(file)), recover(fresh(), journal)]) {
    assert.deepEqual(current(lib).bars, expected)
    assert(current(lib).barsEnabled)
  }
  const restored = current(restore(row.library, id, 0))
  assert.deepEqual(restored.bars, { ...expected, main: barsDefaults.main })
  assert(!restored.barsEnabled)
  assert.deepEqual(parseSnapshot(journal), { ...journal, version: setVersion, bars: expected, theme: themeDefaults, themeEnabled: false,
    marker: markerDefaults, markerEnabled: false, highlights: highlightDefaults, highlightsEnabled: false, skillIcons: { skills: [], talents: [] }, skillIconsEnabled: false, macros: { slots: [] }, macrosEnabled: false, triggers: [], triggersEnabled: false,
    systemMessages: { preset: 'standard' }, systemMessagesEnabled: false })
  assert.throws(() => parseSnapshot({ ...journal, version: 7 }))
  assert.throws(() => parseSnapshot({ ...journal, bars: colors }))
  assert.throws(() => importSet(fresh(), JSON.stringify({ ...file, version: 7 })))
  assert.throws(() => importSet(fresh(), JSON.stringify({ ...file, bars: colors })))
  assert.throws(() => readLibraryRow({ ...raw, schema: 8 }, () => assert.fail('Unexpected write')))
})

test('vitality gestures are reversible and never coalesced with EXP or other fields', () => {
  let lib = editBars(fresh(), barsDefaults, true)
  const start = current(lib).history.length
  const change = (patch: Partial<Bar>) => {
    const { bars } = current(lib)
    lib = editBars(lib, { ...bars, vitality: { ...bars.vitality, ...patch } })
    return current(lib).history.length - start
  }
  assert.equal(change({ color: '#231452' }), 1)
  assert.equal(change({ color: '#123456' }), 1)
  assert.equal(change({ color: null }), 0)
  assert.equal(change({ opacity: 65 }), 1)
  assert.equal(change({ brightness: 98 }), 2)
  const before = current(lib)
  lib = editBars(lib, { ...before.bars, main: colors.main })
  assert.equal(current(lib).history.length - start, 3)
  assert.deepEqual(current(restore(lib, before.id, 0)).bars, before.bars)
})

test('current format requires valid bars even in disabled groups and history; v5 rejects future fields', () => {
  const lib = editBars(fresh(), colors, false)
  const item = current(lib)
  const file = JSON.parse(exportSet(item))
  const snap = snapshot(item)
  for (const override of [{ bars: null }, { bars: undefined }, { barsEnabled: undefined }, { barsEnabled: 1 },
    { bars: { ...colors, vitality: { ...barDefaults, flat: 'true' } } },
    { bars: { ...colors, linked: { ...colors.linked, main: false } } },
    { bars: { ...colors, party: { ...colors.party, hp: { ...colors.party.hp, opacity: -1 } } } }]) {
    assert.throws(() => parseSnapshot({ ...snap, ...override }))
    assert.throws(() => importSet(lib, JSON.stringify({ ...file, ...override })))
    const history = [{ ...item.history[0], ...override }]
    const library = { ...lib, sets: [{ ...item, history }] }
    assert.throws(() => readLibraryRow({ schema: setVersion + 1, revision: 'bad', library }, () => assert.fail('Unexpected write')))
  }
  assert.throws(() => parseSnapshot({ ...snap, version: 5 }))
  assert.throws(() => importSet(lib, JSON.stringify({ ...file, version: 5 })))
  assert.throws(() => readLibraryRow({ schema: 6, revision: 'bad', library: lib }, () => assert.fail('Unexpected write')))
})
