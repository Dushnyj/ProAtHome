import assert from 'node:assert/strict'
import test from 'node:test'
import { version as setVersion } from '../src/sets/library.ts'
import { highlightDefaults } from '../src/highlight/settings.ts'
import { snapshotOf } from '../src/deploy/journal.ts'
import { markerDefaults, markerPresets, type MarkerSettings } from '../src/marker/settings.ts'
import {
  checkpoint, create, current, duplicate, editMarker, editTheme, exportSet, fresh, importSet,
  parseSnapshot, recover, restore, snapshot,
} from '../src/sets/index.ts'
import { readLibraryRow } from '../src/sets/store.ts'

const noWrite = () => assert.fail('Unexpected library write')
const marker: MarkerSettings = {
  ...markerDefaults,
  preset: 'orbit',
  colors: { ...markerDefaults.colors, ring: '#3311FF', arrows: '#EDBC12', flash: '#51CCEA' },
  visible: { ...markerDefaults.visible, flash: false },
}

test('marker settings survive disabled edits, independent mods, history, portable files and recovery', () => {
  const first = fresh()
  for (const lib of [first, create(first, 'Метка')]) {
    assert(!current(lib).markerEnabled)
    assert.deepEqual(current(lib).marker, markerDefaults)
  }
  const input = structuredClone(marker)
  const enabled = editMarker(first, input, true)
  Object.assign(input.colors, { ring: '#FF0000' })
  assert.equal(editMarker(enabled, marker), enabled)
  const other = editTheme(enabled, { ...current(enabled).theme, preset: 'moon' }, true)
  const disabled = editMarker(other, marker, false)
  const item = current(disabled)
  assert.deepEqual(item.marker, marker)
  assert(!item.markerEnabled)
  assert(Object.isFrozen(item.marker) && Object.isFrozen(item.marker.colors) && Object.isFrozen(item.marker.visible))
  assert.deepEqual(snapshot(current(restore(disabled, item.id, 0))), snapshot(current(other)))
  assert.deepEqual(snapshot(current(restore(disabled, item.id, 1))), snapshot(current(enabled)))
  assert.deepEqual(snapshot(current(restore(disabled, item.id, 2))), snapshot(current(first)))
  assert.deepEqual(readLibraryRow({ schema: setVersion + 1, revision: 'current', library: structuredClone(disabled) }, noWrite).library, disabled)
  for (const lib of [other, disabled]) {
    const active = current(lib), saved = snapshot(active)
    assert.equal(saved.version, setVersion)
    assert.deepEqual(parseSnapshot(snapshotOf(saved)), saved)
    for (const copy of [duplicate(lib, active.id), importSet(lib, exportSet(active)), recover(lib, saved)]) {
      const restored = current(copy)
      assert.deepEqual(restored.marker, marker)
      assert.equal(restored.markerEnabled, active.markerEnabled)
      assert(restored.themeEnabled)
      assert.equal(restored.history.length, 0)
    }
  }
})

test('all 16 marker designs survive set export and import with custom ink and hidden layers', () => {
  assert.equal(new Set(markerPresets).size, 16)
  for (const preset of markerPresets) {
    const settings = { ...marker, preset }
    const item = current(editMarker(fresh(), settings, true))
    const restored = current(importSet(fresh(), exportSet(item)))
    assert.deepEqual(restored.marker, settings)
    assert.equal(restored.markerEnabled, true)
  }
})

test('marker gestures are reversible per component, independent of slider, visibility and preset', () => {
  let lib = editMarker(fresh(), markerDefaults, true)
  const adjust = (changes: Partial<MarkerSettings>) => {
    lib = editMarker(lib, { ...current(lib).marker, ...changes })
    return current(lib).history.length
  }
  const color = (part: keyof MarkerSettings['colors'], value: string | null) =>
    adjust({ colors: { ...current(lib).marker.colors, [part]: value } })
  assert.equal(color('ring', '#555555'), 2)
  assert.equal(color('ring', '#666666'), 2)
  assert.equal(color('ring', null), 1)
  assert.equal(color('arrows', '#888888'), 2)
  assert.equal(color('ring', '#111111'), 3)
  assert.equal(adjust({ visible: { ...markerDefaults.visible, arrows: false } }), 4)
  assert.equal(adjust({ brightness: 81 }), 5)
  assert.equal(adjust({ brightness: 82 }), 5)
  lib = checkpoint(lib)
  assert.equal(adjust({ brightness: 83 }), 6)
  assert.equal(adjust({ preset: 'orbit' }), 7)
  assert.equal(current(lib).marker.colors.arrows, '#888888')
})

test('v10 migrates exactly once to a disabled stock marker, including old browser history and applied versions', () => {
  const { id, name, updated, settings, targets, bars, theme } = current(fresh())
  const old = {
    settings, enabled: true, targets, targetsEnabled: true, bars, barsEnabled: true,
    theme: { ...theme, preset: 'bastion' }, themeEnabled: true,
  }
  const prev = { ...old, themeEnabled: false, at: updated }
  const item = { id, name, updated, ...old, history: [prev] }
  const row = { schema: 11, revision: 'v10', library: { active: id, sets: [item] } }
  const before = structuredClone(row)
  const writes: unknown[] = []
  const next = readLibraryRow(row, (key, data) => {
    assert.equal(key, 'library')
    writes.push(structuredClone(data))
  })
  assert.deepEqual(row, before)
  assert.notEqual(next.revision, row.revision)
  assert.equal(next.schema, setVersion + 1)
  assert.deepEqual(writes, [next])
  assert.deepEqual(readLibraryRow(writes[0], noWrite), next)
  const added = { markerEnabled: false, marker: markerDefaults, highlights: highlightDefaults, highlightsEnabled: false, skillIcons: { skills: [], talents: [] }, skillIconsEnabled: false, macros: { slots: [] }, macrosEnabled: false, triggers: [], triggersEnabled: false,
    systemMessages: { preset: 'standard' }, systemMessagesEnabled: false }
  assert.deepEqual(current(next.library), { ...item, ...added, history: [{ ...prev, ...added }] })
  const journal = { version: 10, id, name, ...old }
  const file = { format: 'pro-at-home/set', version: 10, name, ...old }
  const upgraded = { ...journal, version: setVersion, ...added }
  assert.deepEqual(parseSnapshot(snapshotOf(journal)), upgraded)
  for (const lib of [recover(fresh(), journal), importSet(fresh(), JSON.stringify(file))]) {
    assert.deepEqual(snapshot(current(lib)), { ...upgraded, name: current(lib).name, id: lib.active })
  }
  assert.throws(() => parseSnapshot({ ...journal, ...added }))
  assert.throws(() => importSet(fresh(), JSON.stringify({ ...file, ...added })))
  assert.throws(() => readLibraryRow({ ...row, library: next.library }, noWrite))
})

test('current format requires a complete marker even when disabled or stored in undo history', () => {
  const lib = editMarker(fresh(), marker, false)
  const item = current(lib)
  const file = JSON.parse(exportSet(item))
  for (const bad of [
    { markerEnabled: undefined }, { markerEnabled: 1 }, { marker: undefined }, { marker: null },
    { marker: { ...marker, preset: 'constructor' } }, { marker: { ...marker, brightness: -1 } },
    { marker: { ...marker, visible: { ...marker.visible, flash: 1 } } },
    { marker: { ...marker, colors: { ...marker.colors, arrows: '#fff' } } },
  ]) {
    assert.throws(() => importSet(lib, JSON.stringify({ ...file, ...bad })))
    assert.throws(() => parseSnapshot({ ...snapshot(item), ...bad }))
    const history = [{ ...item.history[0], ...bad }]
    for (const set of [{ ...item, ...bad }, { ...item, history }]) {
      const library = { active: item.id, sets: [set] }
      assert.throws(() => readLibraryRow({ schema: setVersion + 1, revision: 'bad', library }, noWrite))
    }
  }
})
