import assert from 'node:assert/strict'
import test from 'node:test'
import { version as setVersion } from '../src/sets/library.ts'
import { highlightDefaults } from '../src/highlight/settings.ts'
import { markerDefaults } from '../src/marker/settings.ts'
import { snapshotOf } from '../src/deploy/journal.ts'
import {
  checkpoint, current, duplicate, editBars, editTheme, exportSet, fresh, importSet,
  parseSnapshot, recover, restore, snapshot,
} from '../src/sets/index.ts'
import { readLibraryRow } from '../src/sets/store.ts'
import {
  parseTheme, standardTheme, styleDefaults, themeDefaults, themePresets, type ThemePreset, type ThemeSettings,
} from '../src/theme/settings.ts'

const noWrite = () => assert.fail('Unexpected library write')
function custom(preset: ThemePreset, panel: string | null, radar = 100): ThemeSettings {
  const style = {
    colors: { ...styleDefaults.colors, panel },
    opacity: { ...styleDefaults.opacity, radar },
  }
  return { ...themeDefaults, styles: { ...themeDefaults.styles, [preset]: style } }
}

test('theme settings are immutable, normalize colors and distinguish stock from a customized standard', () => {
  assert(standardTheme(themeDefaults))
  assert(standardTheme(custom('moon', '#ABCDE0', 0)))
  assert(!standardTheme(custom('standard', '#ABCDE0')))
  assert(!standardTheme(custom('standard', null, 0)))
  assert(!standardTheme({ ...themeDefaults, preset: 'moon' }))
  const parsed = parseTheme(custom('moon', '#abCDe0', 0))
  assert.equal(parsed.styles.moon.colors.panel, '#ABCDE0')
  assert.equal(parsed.styles.moon.opacity.radar, 0)
  assert(Object.isFrozen(parsed.groups) && Object.isFrozen(parsed.styles.moon.colors))
  assert(Object.isFrozen(parsed) && Object.isFrozen(parsed.styles) && Object.isFrozen(parsed.styles.moon.opacity))
  for (const invalid of [-1, 101, 2.5, '50', NaN, Infinity, null, false, undefined]) {
    const opacity = { ...styleDefaults.opacity, shortcuts: invalid }
    const styles = { ...themeDefaults.styles, arcana: { ...styleDefaults, opacity } }
    assert.throws(() => parseTheme({ ...themeDefaults, styles }))
  }
  for (const color of ['#fff', '123456', '#ABCDFF00', '#00000Z', '#ABCDEF ', '#ABCDEF\n', '']) {
    assert.throws(() => parseTheme(custom('bastion', color)))
  }
  let invoked = false
  const groups = Object.defineProperty({ ...themeDefaults.groups }, 'windows', {
    enumerable: true, get() { invoked = true; return true },
  })
  for (const bad of [null, [], { ...themeDefaults, groups }, { ...themeDefaults, [Symbol('extra')]: 0 },
    { ...themeDefaults, styles: Object.create(themeDefaults.styles) }, Object.create(themeDefaults)]) {
    assert.throws(() => parseTheme(bad))
  }
  assert(!invoked)
})

test('current format stores enabled state, groups and all presets independently across edits, copies, exports and recovery', () => {
  const start = fresh()
  assert(!current(start).themeEnabled)
  assert.deepEqual(current(start).theme, themeDefaults)
  const styles = custom('moon', '#123ABC', 50).styles
  const opacity = { ...styles.moon.opacity, chat: 2, hud: 17, tracks: 46, cells: 69, tips: 91 }
  const theme = {
    preset: 'moon' as const,
    styles: { ...styles, moon: { ...styles.moon, opacity }, graphite: custom('graphite', '#ABCDEF', 87).styles.graphite },
    groups: { ...themeDefaults.groups, inventory: false, hud: false },
  }
  const lib = editTheme(start, theme, true)
  assert.equal(editTheme(lib, structuredClone(theme)), lib)
  const item = current(lib)
  const saved = snapshot(item)
  const json = exportSet(item)
  assert.equal(saved.version, setVersion)
  assert.equal(JSON.parse(json).version, setVersion)
  assert.deepEqual(parseSnapshot(snapshotOf(saved)), saved)
  for (const result of [duplicate(lib, item.id), recover(start, saved), importSet(start, json)]) {
    assert.deepEqual(current(result).theme, theme)
    assert(current(result).themeEnabled)
  }
  const off = editTheme(lib, theme, false)
  assert.deepEqual(current(off).theme, theme)
  assert(!current(off).themeEnabled)
  const others = editBars(off, item.bars, true)
  assert.deepEqual(current(others).theme, theme)
  assert.deepEqual(snapshot(current(restore(others, item.id, 1))), saved)
  assert.deepEqual(current(restore(others, item.id, 2)).theme, themeDefaults)
  assert.deepEqual(readLibraryRow({ schema: setVersion + 1, revision: 'current', library: structuredClone(others) }, noWrite).library, others)
})

test('theme gestures coalesce only within the same preset and channel, including inactive styles', () => {
  const first = editTheme(fresh(), themeDefaults, true)
  let lib = first
  for (const color of ['#123456', '#FB0340', '#ABCDEF']) lib = editTheme(lib, custom('moon', color))
  assert.equal(current(lib).history.length, 2)
  assert.equal(current(editTheme(lib, themeDefaults)).history.length, 1)
  lib = editTheme(checkpoint(lib), custom('moon', '#AAAAAA'))
  for (const value of [0, 50, 90]) lib = editTheme(lib, custom('moon', '#AAAAAA', value))
  assert.equal(current(lib).history.length, 4)
  const next = { ...current(lib).theme.styles, standard: custom('standard', null, 50).styles.standard }
  lib = editTheme(lib, { ...themeDefaults, styles: next })
  assert.equal(current(lib).history.length, 5)
  const changed = editTheme(lib, { ...current(lib).theme, preset: 'elysium' })
  assert.equal(current(changed).history.length, 6)
})

test('v7 sets, applied snapshots and schema 8 rows including history preserve vitality, adding only disabled themes', () => {
  const { id, settings, targets, bars, updated } = current(fresh())
  const name = 'До появления тем'
  const prior = { settings, enabled: true, targetsEnabled: true, targets, barsEnabled: true, bars }
  const config = { ...prior, bars: { ...bars, vitality: { ...bars.vitality, color: '#AABBCC', opacity: 82 } } }
  const journal = { id, name, version: 7, ...config }
  const portable = { format: 'pro-at-home/set', name, version: 7, ...config }
  const row = { schema: 8, revision: 'previous', library: { active: id, sets: [{
    id, name, updated, ...config, history: [{ ...prior, at: updated }],
  }] } }
  const untouched = structuredClone(row)
  const written: string[] = []
  const upgraded = readLibraryRow(row, k => written.push(k))
  assert.deepEqual(written, ['library'])
  assert.notEqual(upgraded.revision, row.revision)
  assert.equal(upgraded.schema, setVersion + 1)
  assert.deepEqual(readLibraryRow(structuredClone(upgraded), noWrite), upgraded)
  assert.deepEqual(row, untouched)
  const added = { themeEnabled: false, theme: themeDefaults, marker: markerDefaults, markerEnabled: false, highlights: highlightDefaults, highlightsEnabled: false, skillIcons: { skills: [], talents: [] }, skillIconsEnabled: false, macros: { slots: [] }, macrosEnabled: false, triggers: [], triggersEnabled: false,
    systemMessages: { preset: 'standard' }, systemMessagesEnabled: false }
  assert.deepEqual(parseSnapshot(journal), { ...journal, version: setVersion, ...added })
  for (const source of [upgraded.library, importSet(fresh(), JSON.stringify(portable)), recover(fresh(), journal)]) {
    assert.deepEqual(snapshot(current(source)), { ...journal, id: source.active, version: setVersion, ...added })
  }
  assert.deepEqual(current(upgraded.library).history[0], { ...prior, at: updated, ...added })
  assert.throws(() => parseSnapshot({ ...journal, ...added }))
  assert.throws(() => importSet(fresh(), JSON.stringify({ ...portable, ...added })))
  for (let schema = 9; schema <= setVersion + 1; schema++) assert.throws(() => readLibraryRow({ ...row, schema }, noWrite))
})

test('v8 sets and schema 9 histories inherit the former window and shortcut opacity per preset exactly once', () => {
  const { id, name, updated, settings, targets, bars } = current(fresh())
  const config = { settings, enabled: true, targetsEnabled: false, targets, barsEnabled: true, bars }
  const legacy = (offset: number) => ({
    preset: 'moon', groups: { windows: true, controls: true, radar: true, hud: true, inventory: true, shortcuts: false },
    styles: Object.fromEntries(themePresets.map((preset, i) => [preset, {
      colors: { ...styleDefaults.colors, accent: '#AABB0' + i },
      opacity: { panel: offset + i, radar: 97 - i, shortcuts: 100 - offset - i, slot: 58 + i },
    }])),
  })
  const theme = legacy(0)
  const prior = legacy(20)
  const data = { ...config, theme, themeEnabled: true }
  const journal = { version: 8, id, name, ...data }
  const portable = { format: 'pro-at-home/set', version: 8, name, ...data }
  const entry = { ...config, theme: prior, themeEnabled: false, at: updated }
  const record = { id, name, updated, ...data, history: [entry] }
  const row = { schema: 9, revision: 'v8', library: { active: id, sets: [record] } }
  const before = structuredClone(row)
  const writes: unknown[] = []
  const migrated = readLibraryRow(row, (key, value) => {
    assert.equal(key, 'library')
    writes.push(structuredClone(value))
  })
  assert.equal(migrated.schema, setVersion + 1)
  assert.notEqual(migrated.revision, row.revision)
  assert.deepEqual(writes, [migrated])
  assert.deepEqual(readLibraryRow(writes[0], noWrite), migrated)
  const expected = (old: typeof theme) => ({
    ...old,
    groups: { ...old.groups, community: false, services: false, achievements: false, olympiad: false, exchange: false, special: false },
    styles: Object.fromEntries(themePresets.map(key => {
      const { colors, opacity } = old.styles[key]!
      const { panel, shortcuts } = opacity
      return [key, { colors, opacity: { ...opacity, chat: panel, hud: panel, tracks: panel, cells: shortcuts, tips: panel } }]
    })),
  })
  const added = { markerEnabled: false, marker: markerDefaults, highlights: highlightDefaults, highlightsEnabled: false, skillIcons: { skills: [], talents: [] }, skillIconsEnabled: false, macros: { slots: [] }, macrosEnabled: false, triggers: [], triggersEnabled: false,
    systemMessages: { preset: 'standard' }, systemMessagesEnabled: false }
  const upgraded = { ...journal, version: setVersion, theme: expected(theme), ...added }
  assert.deepEqual(parseSnapshot(snapshotOf(journal)), upgraded)
  for (const lib of [migrated.library, recover(fresh(), journal), importSet(fresh(), JSON.stringify(portable))]) {
    const active = current(lib)
    assert.deepEqual(snapshot(active), { ...upgraded, id: active.id, name: active.name })
    assert.deepEqual(JSON.parse(exportSet(active)), { ...portable, version: setVersion, name: active.name, theme: expected(theme), ...added })
  }
  assert.deepEqual(current(migrated.library).history[0], { ...entry, theme: expected(prior), ...added })
  const restored = current(restore(migrated.library, id, 0))
  assert.equal(restored.themeEnabled, false)
  assert.deepEqual(restored.theme, expected(prior))
  assert.deepEqual(row, before)

  // Neither a newer payload tagged as v8 nor a partial v9 gets defaulted.
  const bad = { ...theme, styles: { ...theme.styles, graphite: {
    ...theme.styles.graphite!, opacity: { ...theme.styles.graphite!.opacity, chat: 25 },
  } } }
  for (const malformed of [bad, expected(theme), { ...theme, styles: { ...theme.styles, moon: {
    ...theme.styles.moon!, opacity: { panel: 100, radar: 100, slot: 100 },
  } } }]) {
    assert.throws(() => parseSnapshot({ ...journal, theme: malformed }))
    assert.throws(() => importSet(fresh(), JSON.stringify({ ...portable, theme: malformed })))
    const history = [{ ...entry, theme: malformed }]
    assert.throws(() => readLibraryRow({ ...row, library: { active: id, sets: [{ ...record, history }] } }, noWrite))
  }
  assert.throws(() => parseSnapshot({ ...journal, version: 9 }))
  assert.throws(() => importSet(fresh(), JSON.stringify({ ...portable, version: 9 })))
  assert.throws(() => readLibraryRow({ ...row, schema: 10 }, noWrite))
  assert.throws(() => readLibraryRow({ ...migrated, schema: setVersion + 2 }, noWrite))
})

test('current format never silently defaults missing, disabled or malformed theme data, including history', () => {
  const lib = editTheme(fresh(), { ...themeDefaults, preset: 'moon' })
  const item = current(lib)
  const file = JSON.parse(exportSet(item))
  const saved = snapshot(item)
  const theme = item.theme
  const invalidStyles = { ...theme.styles, obsidian: { ...styleDefaults, extra: true } }
  for (const bad of [{ themeEnabled: undefined }, { themeEnabled: 1 }, { theme: undefined }, { theme: null },
    { theme: { ...theme, preset: 'constructor' } }, { theme: { ...theme, groups: { ...theme.groups, hud: 1 } } },
    { theme: { ...theme, styles: invalidStyles } }, { theme: { ...theme, styles: { ...theme.styles, moon: null } } }]) {
    assert.throws(() => importSet(lib, JSON.stringify({ ...file, ...bad })))
    assert.throws(() => parseSnapshot({ ...saved, ...bad }))
    const history = [{ ...item.history[0], ...bad }]
    for (const broken of [{ ...item, ...bad }, { ...item, history }]) {
      assert.throws(() => readLibraryRow({ schema: setVersion + 1, revision: 'bad', library: { active: item.id, sets: [broken] } }, noWrite))
    }
  }
})

test('v9 sets: no new files without consent; portable, journal, storage and history share the same migration', () => {
  const start = editTheme(fresh(), custom('moon', '#5544FF', 84), true)
  const { theme, id, name, updated, settings, enabled, targets, targetsEnabled, bars, barsEnabled, themeEnabled } = current(start)
  const old = { ...theme, groups: {
    windows: true, controls: true, radar: false, hud: true, inventory: false, shortcuts: true,
  } }
  const config = { settings, enabled, targets, targetsEnabled, bars, barsEnabled, themeEnabled, theme: old }
  const portable = { format: 'pro-at-home/set', version: 9, name, ...config }
  const prior = { id, version: 9, name, ...config }
  const record = { ...config, id, name, updated, history: [{ ...config, at: updated, themeEnabled: false }] }
  const raw = { schema: 10, revision: 'v9', library: { active: id, sets: [record] } }
  const saved = readLibraryRow(raw, () => {})
  const expected = { ...old, groups: { ...old.groups, community: false, services: false, achievements: false,
    exchange: false, olympiad: false, special: false } }
  assert.equal(saved.schema, setVersion + 1)
  assert.deepEqual(current(saved.library).theme, expected)
  assert.deepEqual(current(saved.library).history[0]?.theme, expected)
  assert.deepEqual(parseSnapshot(prior).theme, expected)
  assert.deepEqual(current(importSet(fresh(), JSON.stringify(portable))).theme, expected)
  assert.throws(() => parseSnapshot({ ...prior, version: 10 }))
})
