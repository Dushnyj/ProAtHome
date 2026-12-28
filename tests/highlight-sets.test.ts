import assert from 'node:assert/strict'
import test from 'node:test'
import { version as setVersion } from '../src/sets/library.ts'
import { snapshotOf } from '../src/deploy/journal.ts'
import { states, untouchedTargets } from '../src/targets/settings.ts'
import {
  changeStyle, highlightDefaults, presetsFor, styleDefault, tracks, type HighlightSettings, type Track,
} from '../src/highlight/settings.ts'
import {
  checkpoint, current, duplicate, editHighlights, editMarker, editTargets, exportSet, fresh, importSet, MAX_SET_BYTES,
  parseSnapshot, recover, restore, snapshot,
} from '../src/sets/index.ts'
import { readLibraryRow } from '../src/sets/store.ts'

const noWrite = () => assert.fail('Unexpected library write')

test('Legacy v12 sets keep dormant styles, never reactivate gold from imports, journals or history', () => {
  const lib = fresh()
  const item = current(lib)
  const gold = changeStyle('gold', { ...highlightDefaults.gold, enabled: true, preset: 'glint' },
    { ...styleDefault('gold', 'glint'), color: '#427355' })
  const legacy = { highlightsEnabled: true, highlights: { ...highlightDefaults, gold } }
  const { id, name, history, updated, skillIcons, skillIconsEnabled, macros, macrosEnabled, triggers: _triggers, triggersEnabled: _triggersEnabled,
    systemMessages: _messages, systemMessagesEnabled: _messagesOn, ...settings } = item
  assert.deepEqual({ macros, macrosEnabled }, { macros: { slots: [] }, macrosEnabled: false })
  const file = JSON.stringify({ format: 'pro-at-home/set', name, version: 12, ...settings, ...legacy })
  const old = { id, name, version: 12, ...settings, ...legacy }
  const row = { id, name, updated, ...settings, ...legacy, history: [{ ...settings, ...legacy, at: updated }] }
  const loaded = readLibraryRow({ schema: 13, revision: 'old', library: { active: id, sets: [row] } },
    key => assert.equal(key, 'library')).library
  for (const value of [current(importSet(lib, file)), parseSnapshot(old), current(recover(lib, old)),
    current(loaded), current(loaded).history[0]!]) {
    assert(!value.highlightsEnabled)
    assert.deepEqual(value.highlights.gold, { ...gold, enabled: false })
  }
  const silver = { ...highlightDefaults.silver, enabled: true, preset: 'outline' as const }
  const mixed = parseSnapshot({ ...old, highlights: { ...legacy.highlights, silver } })
  assert(mixed.highlightsEnabled && mixed.highlights.silver.enabled)
  assert(!mixed.highlights.gold.enabled)
  assert(old.highlights.gold.enabled, 'Do not mutate a journal snapshot')
})

test('v11 stays untouched on disk and migrates once to disabled highlights across files, snapshots and history', () => {
  const { id, name, updated, settings, targets, bars, theme, marker } = current(fresh())
  const config = {
    settings, enabled: true, targets, targetsEnabled: true, bars, barsEnabled: true, theme, themeEnabled: true,
    marker: { ...marker, preset: 'lunar' }, markerEnabled: true,
  }
  const old = { version: 11, id, name, ...config }
  const file = { format: 'pro-at-home/set', version: 11, name, ...config }
  const prev = { ...config, at: updated, themeEnabled: false }
  const item = { id, name, updated, ...config, history: [prev] }
  const row = { schema: 12, revision: 'v11', library: { active: id, sets: [item] } }
  const before = structuredClone(row)
  const writes: unknown[] = []
  const next = readLibraryRow(row, (key, value) => {
    assert.equal(key, 'library')
    writes.push(structuredClone(value))
  })
  const added = { highlightsEnabled: false, skillIcons: { skills: [], talents: [] }, skillIconsEnabled: false, macros: { slots: [] }, macrosEnabled: false, triggers: [], triggersEnabled: false,
    systemMessages: { preset: 'standard' }, systemMessagesEnabled: false, highlights: highlightDefaults }
  assert.notEqual(next.revision, row.revision)
  assert.equal(next.schema, setVersion + 1)
  assert.deepEqual(row, before)
  assert.deepEqual(writes, [next])
  assert.deepEqual(readLibraryRow(writes[0], noWrite), next)
  assert.deepEqual(current(next.library), { ...item, ...added, history: [{ ...prev, ...added }] })
  const journal = snapshotOf(old)
  const upgraded = { ...old, version: setVersion, ...added }
  assert.deepEqual(parseSnapshot(journal), upgraded)
  assert.deepEqual(journal, old)
  for (const lib of [recover(fresh(), old), importSet(fresh(), JSON.stringify(file))]) {
    assert.deepEqual(snapshot(current(lib)), { ...upgraded, id: lib.active, name: current(lib).name })
  }
  assert.throws(() => parseSnapshot({ ...old, ...added }))
  assert.throws(() => importSet(fresh(), JSON.stringify({ ...file, ...added })))
  assert.throws(() => readLibraryRow({ ...next, schema: 12 }, noWrite))
})

test('All saved highlight styles fit the portable and journal limits; unrelated edits preserve them', () => {
  const lib = fresh()
  const changed: HighlightSettings = structuredClone(highlightDefaults)
  for (const track of tracks) {
    for (const design of presetsFor(track)) {
      if (design === 'standard' || design === 'off') continue
      changed[track] = changeStyle(track, changed[track], { ...styleDefault(track, design), opacity: 12 })
    }
    changed[track] = { ...changed[track], preset: 'glint', enabled: track !== 'gold' }
  }
  const edited = editHighlights(lib, changed, true)
  const withMarker = editMarker(edited, current(lib).marker, true)
  const disabled = editHighlights(withMarker, changed, false)
  const item = current(disabled)
  assert(!item.highlightsEnabled)
  assert(item.markerEnabled)
  assert.deepEqual(item.highlights, changed)
  assert.deepEqual(current(restore(disabled, item.id, 0)).highlights, changed)
  assert(current(restore(disabled, item.id, 0)).highlightsEnabled)
  assert.deepEqual(current(restore(disabled, item.id, 2)).highlights, highlightDefaults)
  const txt = exportSet(item)
  assert(Buffer.byteLength(txt) < MAX_SET_BYTES)
  // User-provided pixels are the largest payload in a portable set.
  const icons = structuredClone(untouchedTargets)
  for (const key of states) icons[key] = { ...icons[key], symbol: 'custom', custom: Buffer.alloc(4096, 255).toString('base64') }
  const all = current(editTargets(disabled, icons, true))
  const portable = exportSet(all)
  assert(Buffer.byteLength(portable) < MAX_SET_BYTES)
  assert.deepEqual(current(importSet(lib, portable)).highlights, changed)
  assert.deepEqual(parseSnapshot(snapshotOf(snapshot(all))), snapshot(all))
  assert.deepEqual(parseSnapshot(snapshotOf(snapshot(item))), snapshot(item))
  assert.deepEqual(readLibraryRow({ schema: setVersion + 1, revision: 'saved', library: disabled }, noWrite).library, disabled)
  for (const copy of [duplicate(disabled, item.id), importSet(lib, txt), recover(lib, snapshot(item))]) {
    assert.deepEqual(current(copy).highlights, changed)
    assert(!current(copy).highlightsEnabled)
    assert(current(copy).markerEnabled)
  }
  assert.equal(editHighlights(disabled, changed), disabled)
})

test('Highlight color/slider gestures are scoped by track, preset and control, even across sparse defaults', () => {
  let lib = editHighlights(fresh(), highlightDefaults, true)
  const sample = (track: Track, design: 'pulse' | 'corners', values: { color?: string; opacity?: number }) => {
    const { highlights } = current(lib), entry = highlights[track]
    const style = entry.styles[design] ?? styleDefault(track, design)
    const changed = changeStyle(track, entry, { ...style, ...values })
    lib = editHighlights(lib, { ...highlights, [track]: changed })
    return current(lib).history.length
  }
  assert.equal(sample('silver', 'pulse', { opacity: 92 }), 2)
  assert.equal(sample('silver', 'pulse', { opacity: 80 }), 2)
  assert.equal(sample('silver', 'pulse', { opacity: 100 }), 1)
  assert.equal(sample('silver', 'corners', { color: '#222222' }), 2)
  assert.equal(sample('silver', 'corners', { color: '#BBBBBB' }), 2)
  assert.equal(sample('gold', 'corners', { color: '#222222' }), 3)
  assert.equal(sample('gold', 'pulse', { color: '#222222' }), 4)
  assert.equal(sample('gold', 'pulse', { opacity: 57 }), 5)
  lib = checkpoint(lib)
  assert.equal(sample('gold', 'pulse', { opacity: 63 }), 6)
})

test('tab storage, undo versions, imports and journal reject invalid highlights even when disabled', () => {
  const lib = editHighlights(fresh(), highlightDefaults, true)
  const item = current(lib), file = JSON.parse(exportSet(item))
  for (const bad of [
    { highlightsEnabled: 'yes' }, { highlightsEnabled: undefined }, { highlights: undefined },
    { highlights: null }, { highlights: { ...highlightDefaults, silver: undefined } },
    { highlights: { ...highlightDefaults, flash: { ...highlightDefaults.flash, preset: 'pulse' } } },
  ]) {
    assert.throws(() => parseSnapshot({ ...snapshot(item), ...bad }))
    assert.throws(() => importSet(lib, JSON.stringify({ ...file, ...bad })))
    for (const set of [{ ...item, ...bad }, { ...item, history: [{ ...item.history[0], ...bad }] }]) {
      assert.throws(() => readLibraryRow({ schema: setVersion + 1, revision: 'bad', library: { active: item.id, sets: [set] } }, noWrite))
    }
  }
})
