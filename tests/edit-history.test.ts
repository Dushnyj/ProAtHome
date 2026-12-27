import assert from 'node:assert/strict'
import test from 'node:test'
import * as sets from '../src/sets/index.ts'
import { targetDefaults } from '../src/targets/settings.ts'

const image = Buffer.alloc(32 * 32 * 4, 33).toString('base64')

test('all eight editors: edit while off, toggle, reset and undo only their own settings', () => {
  const history = new sets.EditHistory()
  let lib = sets.fresh()
  const base = sets.current(lib)
  const steps = [
    ['settings', 'enabled', () => sets.edit(lib, { ...base.settings, numbers: 'remaining' })],
    ['bars', 'barsEnabled', () => sets.editBars(lib, {
      ...base.bars, vitality: { ...base.bars.vitality, opacity: 65 },
    })],
    ['theme', 'themeEnabled', () => sets.editTheme(lib, { ...base.theme, preset: 'moon' })],
    ['marker', 'markerEnabled', () => sets.editMarker(lib, { ...base.marker, preset: 'orbit' })],
    ['targets', 'targetsEnabled', () => sets.editTargets(lib, targetDefaults)],
    ['highlights', 'highlightsEnabled', () => sets.editHighlights(lib, {
      ...base.highlights, silver: { ...base.highlights.silver, enabled: true },
    })],
    ['macros', 'macrosEnabled', () => sets.editMacros(lib, { slots: [{ slot: 1, image }, { slot: 2, image }] })],
    ['skillIcons', 'skillIconsEnabled', () => sets.editSkillIcons(lib, {
      skills: [{ id: 1086, field: 'icon', levels: [1,101], image, allowShared: false }], talents: [],
    })],
  ] as const
  for (const [section,flag,edit] of steps) {
    assert(!sets.canReset(sets.current(lib), section))
    const changed = edit()
    history.record(section, lib, changed)
    lib = changed
    assert(sets.canReset(sets.current(lib), section))
    assert(!sets.current(lib)[flag])
    assert(history.canUndo(lib, section))
    lib = sets.setEnabled(lib, flag, true)
  }
  const all = sets.current(lib)
  for (const [section,flag] of steps) {
    const reset = sets.resetSection(lib, section)
    history.record(section, lib, reset)
    assert(sets.current(reset)[flag])
    assert.deepEqual(sets.current(reset)[section], base[section])
    lib = history.undo(reset, section)
    assert.deepEqual(sets.current(lib)[section], all[section])
    assert(sets.current(lib)[flag])
  }
  // The persisted whole-set history has now wrapped. Other editors' actions
  // must neither evict nor rewind this section's last change.
  for (const [section,flag] of steps) {
    lib = sets.setEnabled(lib, flag, false)
    lib = history.undo(lib, section)
    assert.deepEqual(sets.current(lib)[section], base[section])
    assert(!sets.current(lib)[flag])
    assert(!history.canUndo(lib, section))
  }
})

test('one slider drag is one undo step, cancelled gestures and no-ops do not consume earlier edits', () => {
  const history = new sets.EditHistory()
  let lib = sets.fresh()
  const base = sets.current(lib)
  function drag(shadeOpacity: number) {
    const after = sets.edit(lib, { ...base.settings, shadeOpacity })
    history.record('settings', lib, after)
    lib = after
  }
  drag(10)
  drag(16)
  drag(16)
  lib = sets.checkpoint(lib)
  drag(22)
  drag(16)
  lib = sets.create(lib, 'Other')
  assert(!history.canUndo(lib, 'settings'))
  drag(82)
  lib = sets.select(lib, base.id)
  assert.equal(sets.current(lib).settings.shadeOpacity, 16)
  assert(history.canUndo(lib, 'settings'))
  lib = history.undo(lib, 'settings')
  assert.deepEqual(sets.current(lib).settings, base.settings)
  assert.equal(sets.current(lib).enabled, false)
  assert.equal(lib.sets.find(s => s.id !== base.id)!.settings.shadeOpacity, 82)
  assert.equal(history.undo(lib, 'settings'), lib)
  drag(25)
  history.clear(base.id)
  assert(!history.canUndo(lib, 'settings'))
})
