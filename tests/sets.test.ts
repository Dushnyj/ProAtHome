import assert from 'node:assert/strict'
import test from 'node:test'
import { highlightDefaults } from '../src/highlight/settings.ts'
import { markerDefaults } from '../src/marker/settings.ts'
import { themeDefaults } from '../src/theme/settings.ts'
import {
  checkpoint, create, current, duplicate, edit, editTargets, exportSet, fresh, importSet, MAX_SET_BYTES,
  parseSnapshot, recover, remove, rename, restore, select, snapshot, type Library,
} from '../src/sets/index.ts'
import { parseLibrary, version as setVersion } from '../src/sets/library.ts'
import { readLibraryRow } from '../src/sets/store.ts'
import { barsDefaults } from '../src/bars/settings.ts'
import { defaults, parseSettings, type Settings } from '../src/cooldown/settings.ts'
import { targetDefaults, untouchedTargets, type TargetSettings } from '../src/targets/settings.ts'
import { errorText } from '../src/messages.ts'

const oldDemo = {
  style: 'outline', direction: 'clockwise', shadeColor: '#050910', shadeOpacity: 47, fade: true,
  outlineColor: '#29EBFF', thickness: 2, nearReady: true, nearColor: '#52FFB5',
  numbers: 'elapsed', textColor: '#FFFFFF', fontSize: 7, position: 'bottom-right',
  percent: false, stroke: true, strokeColor: '#050910', shadow: false, inset: 3,
  finish: 'glow', finishColor: '#52FFB5', intensity: 90,
} as const
const demo: Settings = { ...defaults, ...oldDemo }
const added = {
  horizonDirection: 'up', shutterDirection: 'horizontal', lineColor: '#29EBFF', lineWidth: 1, lineGlow: true,
} as const
const oldSettings = (s: Settings) => Object.fromEntries(
  (Object.keys(oldDemo) as (keyof typeof oldDemo)[]).map(k => [k, s[k]]))
function oldLibrary(lib: Library, settingsOf: (s: Settings) => unknown = oldSettings) {
  return { active: lib.active, sets: lib.sets.map(item => ({
    id: item.id, name: item.name, enabled: item.enabled, updated: item.updated, settings: settingsOf(item.settings),
    history: item.history.map(v => ({ at: v.at, enabled: v.enabled, settings: settingsOf(v.settings) })),
  })) }
}

test('upgrades only untouched disabled demo defaults in an unversioned browser library', () => {
  let lib = create(fresh(), 'Переименованный', demo)
  const untouched = current(lib)
  lib = create(lib, 'Включённый', demo, true)
  lib = create(lib, 'С правкой', { ...demo, shadow: true })
  lib = create(lib, 'С историей', { ...demo, intensity: 80 })
  lib = edit(lib, demo)
  const prior = { revision: 'before', library: oldLibrary(lib) }
  const before = structuredClone(prior)
  const rows = new Map<string, unknown>()
  const next = readLibraryRow(prior, (key, value) => rows.set(key, structuredClone(value)))
  assert.deepEqual(rows.get('library-before-standard'), prior)
  assert.deepEqual(rows.get('library'), next)
  assert.notEqual(next.revision, prior.revision)
  assert.deepEqual(next.library, { active: lib.active, sets: lib.sets.map(item =>
    item === untouched ? { ...item, settings: defaults } : item) })
  assert.deepEqual(prior, before)
  assert.equal(current(next.library).history[0]?.settings.intensity, 80)
  assert(Object.isFrozen(next.library.sets[1]!.settings))
  assert.deepEqual(readLibraryRow(rows.get('library'), () => assert.fail('Unexpected second migration')), next)
})

test('storage migration never changes imported sets, applied snapshots or unknown schemas', () => {
  const original = current(create(fresh(), 'Демо', demo))
  const stale = snapshot(original)
  const imported = importSet(fresh(), exportSet(original))
  const row = readLibraryRow({ revision: 'before', library: oldLibrary(fresh()) }, key => assert.equal(key, 'library'))
  const saved = { ...row, library: imported }
  const noWrite = () => assert.fail('Unexpected write')
  assert.deepEqual(readLibraryRow(structuredClone(saved), noWrite), saved)
  assert.deepEqual(current(imported).settings, demo)
  assert.deepEqual(parseSnapshot(stale).settings, demo)
  assert.throws(() => readLibraryRow({ ...saved, schema: 99 }, noWrite), /Версия хранилища/)
  assert.throws(() => readLibraryRow({ revision: 'before', library: { ...oldLibrary(imported), active: 'invalid' } }, noWrite), /выбранного набора/)
})

test('schema 2 upgrades every set and version once without rerunning the demo migration', () => {
  let lib = create(fresh(), 'Демо', demo)
  lib = create(lib, 'Архив', { ...demo, percent: true, outlineColor: '#112233', thickness: 4 }, true)
  lib = edit(lib, { ...current(lib).settings, style: 'none', intensity: 1 }, false)
  lib = edit(lib, { ...current(lib).settings, style: 'radial', textColor: '#FE77AD' })
  const raw = { schema: 2, revision: 'old', library: oldLibrary(lib) }
  const writes = new Map<string, unknown>()
  const migrated = readLibraryRow(structuredClone(raw), (k, value) => writes.set(k, structuredClone(value)))
  assert.equal(migrated.schema, setVersion + 1)
  assert.notEqual(migrated.revision, raw.revision)
  assert.deepEqual([...writes.keys()], ['library'])
  assert.deepEqual(migrated.library, lib)
  assert.deepEqual(oldLibrary(migrated.library), raw.library)
  assert.deepEqual(readLibraryRow(writes.get('library'), () => assert.fail('Unexpected second upgrade')), migrated)
  const active = current(migrated.library)
  assert.equal(active.history.length, 2)
  assert.deepEqual(current(restore(migrated.library, active.id, 1)).settings, {
    ...demo, percent: true, outlineColor: '#112233', thickness: 4,
  })
  assert(Object.isFrozen(active.history[1]!.settings))
})

test('v1 settings, portable files and journal snapshots gain only the five new defaults', () => {
  const lib = fresh()
  const old = { ...oldDemo, shadeColor: '#aaaabb', thickness: 4, numbers: 'remaining', percent: true }
  assert.equal(Object.keys(old).length, 21)
  const expected = { ...old, shadeColor: '#AAAABB', ...added }
  assert.deepEqual(parseSettings(old), expected)
  const file = { format: 'pro-at-home/set', version: 1, name: 'Старый', enabled: true, settings: old }
  const imported = current(importSet(lib, JSON.stringify(file)))
  assert.deepEqual(imported.settings, expected)
  assert.equal(imported.enabled, true)
  assert.deepEqual(JSON.parse(exportSet(imported)), {
    ...file, version: setVersion, settings: expected, targets: untouchedTargets, targetsEnabled: false,
    bars: barsDefaults, barsEnabled: false, theme: themeDefaults, themeEnabled: false,
    marker: markerDefaults, markerEnabled: false, highlights: highlightDefaults, highlightsEnabled: false, skillIcons: { skills: [], talents: [] }, skillIconsEnabled: false, macros: { slots: [] }, macrosEnabled: false, triggers: [], triggersEnabled: false,
    systemMessages: { preset: 'standard' }, systemMessagesEnabled: false,
  })
  const saved = { id: imported.id, name: imported.name, settings: old, enabled: true }
  const before = JSON.stringify(saved)
  assert.deepEqual(parseSnapshot(saved), snapshot(imported))
  assert.deepEqual(current(recover(lib, saved)).settings, expected)
  assert.equal(JSON.stringify(saved), before, 'leave checksummed deployment data intact')
})

test('schema 3 and v2 portable and applied sets migrate without changing any prior cooldown fields', () => {
  const lib = edit(create(fresh(), 'Прежний', demo, true), {
    ...demo, style: 'shutter', shutterDirection: 'diagonal', lineGlow: false, lineWidth: 3,
  })
  const raw = { schema: 3, revision: 'previous', library: oldLibrary(lib, s => s) }
  const writes = new Map<string, unknown>()
  const next = readLibraryRow(structuredClone(raw), (k, v) => writes.set(k, structuredClone(v)))
  assert.equal(next.schema, setVersion + 1)
  assert.notEqual(next.revision, raw.revision)
  assert.deepEqual([...writes.keys()], ['library'])
  assert.deepEqual(next.library, lib)
  assert.deepEqual(oldLibrary(next.library, s => s), raw.library)
  assert.deepEqual(readLibraryRow(writes.get('library'), () => assert.fail('Unexpected migration')), next)
  const set = current(next.library)
  assert.deepEqual(set.targets, untouchedTargets)
  assert.equal(set.targetsEnabled, false)
  assert.equal(set.history[0]?.targetsEnabled, false)
  assert.deepEqual(set.history[0]?.targets, untouchedTargets)
  const { name, settings, enabled } = set
  const old = { version: 2, name, settings, enabled }
  const stored = { ...old, id: set.id }
  const json = JSON.stringify({ ...old, format: 'pro-at-home/set' })
  assert.deepEqual(parseSnapshot(stored), snapshot(set))
  const truncated = oldSettings(defaults)
  assert.throws(() => parseSnapshot({ ...stored, settings: truncated }))
  assert.throws(() => importSet(fresh(), JSON.stringify({ ...old, format: 'pro-at-home/set', settings: truncated })))
  assert.throws(() => readLibraryRow({ ...raw, library: oldLibrary(lib) }, () => assert.fail('Unexpected migration')))
  for (const migrated of [importSet(fresh(), json), recover(fresh(), stored)]) {
    assert.deepEqual(current(migrated).settings, settings)
    assert.equal(current(migrated).enabled, true)
    assert.deepEqual(current(migrated).targets, untouchedTargets)
    assert.equal(current(migrated).targetsEnabled, false)
  }
})

test('target and cooldown edits persist independently through full-set history, copies and snapshots', () => {
  const lib = fresh()
  assert.equal(current(lib).targetsEnabled, false)
  assert.deepEqual(current(lib).targets, untouchedTargets)
  const targets: TargetSettings = {
    normal: { ...targetDefaults.normal, visible: false },
    target: { ...targetDefaults.target, color: '#A1BBF5', stroke: 1, strokeColor: '#112233' },
    attack: { ...targetDefaults.attack, opacity: 85, size: 12, symbol: 'wing' },
  }
  const expected = structuredClone(targets)
  const first = editTargets(lib, targets, true)
  const second = edit(first, demo, true)
  const set = current(second)
  assert.equal(set.enabled, true)
  assert.equal(set.targetsEnabled, true)
  assert.equal(set.history.length, 2)
  assert.deepEqual(set.history[0]?.targets, expected)
  assert.equal(set.history[0]?.targetsEnabled, true)
  assert.equal(set.history[0]?.enabled, false)
  assert.equal(set.history[1]?.targetsEnabled, false)
  assert.deepEqual(set.history[1]?.targets, untouchedTargets)
  const applied = snapshot(set)
  Object.assign(targets.attack, { opacity: 3 })
  assert.deepEqual(set.targets, expected)
  assert.deepEqual(applied.targets, expected)
  assert(Object.isFrozen(applied.targets))
  assert(Object.isFrozen(set.targets.attack))
  assert(Object.isFrozen(set.history[0]?.targets.target))
  assert.deepEqual(parseLibrary(structuredClone(second)), second)
  assert.equal(editTargets(second, expected), second)
  for (const copy of [duplicate(second, set.id), importSet(second, exportSet(set)), recover(second, applied)]) {
    const item = current(copy)
    assert.deepEqual(item.settings, demo)
    assert.deepEqual(item.targets, expected)
    assert.equal(item.enabled, true)
    assert.equal(item.targetsEnabled, true)
    assert.notEqual(item.id, set.id)
    assert.equal(item.history.length, 0)
  }
  const off = editTargets(second, expected, false)
  assert.deepEqual(current(off).settings, demo)
  assert.equal(current(off).enabled, true)
  assert.deepEqual(current(off).targets, expected)
  assert.equal(current(off).targetsEnabled, false)
  assert.deepEqual(snapshot(current(restore(off, set.id, 0))), applied)
  assert.deepEqual(snapshot(current(restore(second, set.id, 1))), snapshot(current(lib)))
})

test('target sliders and colors coalesce only within the same state and field; canceled gestures do not evict history', () => {
  let lib = fresh()
  const adjust = (state: keyof TargetSettings, props: Partial<TargetSettings['normal']>) => {
    const t = current(lib).targets
    lib = editTargets(lib, { ...t, [state]: { ...t[state], ...props } })
    return current(lib).history.length
  }
  assert.equal(adjust('normal', { opacity: 60 }), 1)
  assert.equal(adjust('normal', { opacity: 58 }), 1)
  assert.equal(adjust('attack', { opacity: 30 }), 2)
  assert.equal(adjust('attack', { opacity: 20 }), 2)
  assert.equal(adjust('attack', { color: '#0011EE' }), 3)
  assert.equal(adjust('attack', { color: '#CC22FF' }), 3)
  assert.equal(adjust('attack', { color: null }), 2)
  lib = checkpoint(lib)
  assert.equal(adjust('attack', { opacity: 44 }), 3)
  lib = edit(lib, { ...defaults, shadeOpacity: 20 })
  assert.equal(adjust('attack', { opacity: 55 }), 5)
  for (let i = 0; i < 24; i++) {
    lib = checkpoint(lib)
    adjust('normal', { opacity: i + 1 })
  }
  const before = current(lib)
  assert.equal(before.history.length, 20)
  assert.equal(adjust('target', { size: 8 }), 20)
  assert.equal(adjust('target', { size: before.targets.target.size }), 20)
  assert.deepEqual(current(lib).history, before.history)
})

test('missing or malformed target data cannot downgrade a current set, history entry, or journal snapshot', () => {
  const lib = edit(fresh(), defaults, true)
  const set = current(lib)
  const file = JSON.parse(exportSet(set))
  const applied = snapshot(set)
  const noWrite = () => assert.fail('Do not overwrite a corrupt row')
  const old = oldLibrary(lib, s => s)
  assert.throws(() => readLibraryRow({ revision: 'before', schema: setVersion + 1, library: old }, noWrite))
  assert.throws(() => readLibraryRow({ revision: 'before', schema: 3, library: lib }, noWrite))
  assert.throws(() => importSet(lib, JSON.stringify({ ...file, version: 2 })))
  assert.throws(() => parseSnapshot({ ...applied, version: 2 }))
  const invalid = { ...set.targets, target: { ...set.targets.target, opacity: -1 } }
  for (const bad of [{ targets: undefined }, { targets: null }, { targetsEnabled: 0 },
    { targetsEnabled: undefined }, { targets: invalid }, { targets: { ...set.targets, extra: true } }]) {
    assert.throws(() => importSet(lib, JSON.stringify({ ...file, ...bad })))
    assert.throws(() => parseSnapshot({ ...applied, ...bad }))
    const history = [{ ...set.history[0], ...bad }]
    assert.throws(() => readLibraryRow({ revision: 'a', schema: setVersion + 1,
      library: { ...lib, sets: [{ ...set, history }] } }, noWrite))
  }
  assert.throws(() => editTargets(lib, invalid))
  assert.deepEqual(current(lib).targets, untouchedTargets)
})

test('horizon and shutter settings round-trip independently of contour width, including inactive fields', () => {
  for (const style of ['horizon', 'shutter'] as const) {
    const config: Settings = {
      ...defaults, style, horizonDirection: 'left', shutterDirection: 'diagonal',
      lineWidth: 3, lineGlow: false, lineColor: '#A0C2FF', thickness: 4, outlineColor: '#FC8D35',
      nearReady: false, nearColor: '#AECBDF', finish: 'outline',
    }
    const lib = create(fresh(), 'Пример', config, true)
    const source = current(lib)
    const data = JSON.parse(exportSet(source))
    assert.equal(data.version, setVersion)
    assert.deepEqual(data.settings, config)
    assert.deepEqual(current(importSet(lib, JSON.stringify(data))).settings, config)
    assert.deepEqual(current(recover(lib, snapshot(source))).settings, config)
    const changed = edit(lib, { ...config, lineWidth: 1 })
    assert.deepEqual(current(restore(changed, source.id, 0)).settings, config)
  }
})

test('versions are binding for imports, snapshots and browser rows including history', () => {
  const lib = edit(fresh(), defaults, true)
  const set = current(lib)
  const file = JSON.parse(exportSet(set))
  const applied = snapshot(set)
  const legacy = oldSettings(defaults)
  const noWrite = () => assert.fail('Do not overwrite a corrupt or unsupported row')
  const row = { schema: setVersion + 1, revision: 'current', library: lib }
  const missing = { ...defaults } as Partial<Settings>
  delete missing.lineGlow
  for (const settings of [legacy, missing, { ...defaults, lineWidth: 4 }]) {
    assert.throws(() => importSet(lib, JSON.stringify({ ...file, settings })))
    assert.throws(() => parseSnapshot({ ...applied, settings }))
    assert.throws(() => readLibraryRow({ ...row, library: { ...lib, sets: [{ ...set, settings }] } }, noWrite))
    const history = [{ ...set.history[0], settings }]
    assert.throws(() => readLibraryRow({ ...row, library: { ...lib, sets: [{ ...set, history }] } }, noWrite))
  }
  assert.throws(() => readLibraryRow({ ...row, schema: 2 }, noWrite))
  assert.throws(() => parseSnapshot({ ...applied, version: setVersion + 1 }))
  const { id, name, enabled } = applied
  for (const settings of [defaults, { ...legacy, style: 'horizon' }, { ...legacy, style: 'shutter' },
    { ...legacy, lineColor: '#00CAFE' }, { ...legacy, fade: 1 }]) {
    assert.throws(() => importSet(lib, JSON.stringify({ format: file.format, name, enabled, version: 1, settings })))
    assert.throws(() => parseSnapshot({ id, name, enabled, settings }))
  }
})

test('line properties follow the strict schema even when the visible style is radial', () => {
  for (const horizonDirection of ['up', 'down', 'right', 'left'])
    assert.equal(parseSettings({ ...defaults, horizonDirection }).horizonDirection, horizonDirection)
  for (const shutterDirection of ['horizontal', 'vertical', 'diagonal'])
    assert.equal(parseSettings({ ...defaults, shutterDirection }).shutterDirection, shutterDirection)
  for (const lineWidth of [1, 2, 3]) assert.equal(parseSettings({ ...defaults, lineWidth }).lineWidth, lineWidth)
  assert.equal(parseSettings({ ...defaults, lineColor: '#ffaabb' }).lineColor, '#FFAABB')
  for (const changes of [{ horizonDirection: 'horizontal' }, { shutterDirection: 'down' },
    { lineColor: '#AAA' }, { lineColor: '#11ZZ99' }, { lineGlow: 1 }, { lineGlow: 'true' },
    { lineWidth: 0 }, { lineWidth: 1.5 }, { lineWidth: 4 }, { lineWidth: '2' }, { lineWidth: null }]) {
    const key = Object.keys(changes)[0]!
    assert.throws(() => parseSettings({ ...defaults, ...changes }), (e: unknown) =>
      errorText(e, 'ru') === 'Недопустимый параметр перезарядки: ' + key &&
      errorText(e, 'en') === 'Invalid cooldown setting: ' + key)
  }
  assert.throws(() => parseSettings({ ...oldDemo, style: 'shutter' }))
  assert.throws(() => parseSettings({ ...oldDemo, style: 'horizon' }))
  assert.throws(() => parseSettings({ ...defaults, extra: true }))
})

test('sets keep independent edits, selection, names and immutable applied snapshots', () => {
  const start = fresh()
  const first = current(start)
  assert.equal(first.name, 'Основной')
  assert.equal(first.enabled, false)
  assert.equal(current(create(start, 'Без правок')).enabled, false)
  const copy = duplicate(start, first.id)
  assert.notEqual(copy.active, first.id)
  const changes = { ...first.settings, percent: !first.settings.percent }
  const edited = edit(copy, changes, false)
  const applied = snapshot(current(edited))
  changes.percent = first.settings.percent
  assert.notEqual(applied.settings.percent, changes.percent)
  assert(Object.isFrozen(current(edited).settings))
  assert.equal(current(edited).enabled, false)
  assert.equal(current(select(edited, first.id)), first)
  assert.equal(current(copy).history.length, 0)
  assert.deepEqual(Object.keys(applied).sort(), [
    'bars', 'barsEnabled', 'enabled', 'highlights', 'highlightsEnabled', 'id', 'macros', 'macrosEnabled', 'marker', 'markerEnabled', 'name', 'settings', 'skillIcons', 'skillIconsEnabled', 'systemMessages', 'systemMessagesEnabled', 'targets', 'targetsEnabled', 'theme', 'themeEnabled', 'triggers', 'triggersEnabled', 'version',
  ])
  assert.equal(applied.version, 17)
  assert.deepEqual(parseSnapshot(applied), applied)
  const named = rename(edited, edited.active, '  PvP  ')
  assert.equal(current(named).name, 'PvP')
  assert.notEqual(applied.name, 'PvP')
  assert.equal(remove(named, named.active).active, first.id)
  assert.throws(() => remove(start, first.id))
  assert.throws(() => select(named, 'missing'))
})

test('coalesces slider samples, not different controls, and remembers reversible versions', () => {
  const start = fresh()
  const before = current(start)
  const opacity = (value: number) => ({ ...before.settings, shadeOpacity: value })
  const values = [10, 20, 33].filter(v => v !== before.settings.shadeOpacity)
  let lib = start
  for (const n of values) lib = edit(lib, opacity(n))
  assert.equal(current(lib).history.length, 1)
  assert.deepEqual(current(lib).history[0]?.settings, before.settings)
  const after = current(lib).settings
  assert.equal(edit(lib, after), lib)
  lib = edit(checkpoint(lib), opacity(56))
  const changed = current(lib)
  assert.equal(changed.history.length, 2)
  assert.deepEqual(changed.history[0]?.settings, after)
  lib = edit(lib, changed.settings, true)
  assert.equal(current(lib).history.length, 3)
  const recovered = restore(lib, lib.active, 2)
  assert.deepEqual(current(recovered).settings, before.settings)
  assert.equal(current(recovered).enabled, false)
  assert.equal(current(recovered).history[0]?.enabled, true)
  assert.throws(() => restore(lib, lib.active, 500))
  for (let n = 0; n < 32; n++) lib = edit(checkpoint(lib), opacity(n))
  assert.equal(current(lib).history.length, 20)
})

test('a set file contains no local IDs, history or game data, imports as a fresh copy', () => {
  const start = fresh()
  const modified = edit(start, current(start).settings, true)
  const outfit = current(modified)
  const json = exportSet(outfit)
  assert.deepEqual(JSON.parse(json), {
    format: 'pro-at-home/set', version: setVersion, name: outfit.name, settings: outfit.settings, enabled: true,
    targets: untouchedTargets, targetsEnabled: false, bars: barsDefaults, barsEnabled: false, theme: themeDefaults, themeEnabled: false,
    marker: markerDefaults, markerEnabled: false, highlights: highlightDefaults, highlightsEnabled: false, skillIcons: { skills: [], talents: [] }, skillIconsEnabled: false, macros: { slots: [] }, macrosEnabled: false, triggers: [], triggersEnabled: false,
    systemMessages: { preset: 'standard' }, systemMessagesEnabled: false,
  })
  const imported = importSet(modified, json)
  assert.equal(imported.sets.length, 2)
  assert.equal(current(imported).enabled, true)
  assert.notEqual(imported.active, outfit.id)
  assert.notEqual(current(imported).name, outfit.name)
  const applied = recover(imported, snapshot(outfit))
  assert.equal(applied.sets.length, 3)
  assert.deepEqual(current(applied).settings, outfit.settings)
  assert.equal(current(applied).enabled, true)
  assert.equal(current(applied).history.length, 0)
  assert.equal(new Set(applied.sets.map(o => o.name)).size, 3)
  assert.equal(new Set(applied.sets.map(o => o.id)).size, 3)
})

test('returning a slider to its start cancels the gesture and importing a long name keeps it valid', () => {
  const lib = fresh()
  const state = current(lib).settings
  const moving = edit(lib, { ...state, intensity: state.intensity === 0 ? 1 : 0 })
  const reset = edit(moving, state)
  assert.equal(current(reset).history.length, 0)
  const named = rename(reset, reset.active, 'Я'.repeat(64))
  const copy = importSet(named, exportSet(current(named)))
  assert.equal(current(copy).name, 'Я'.repeat(60) + ' (2)')
  assert.deepEqual(parseLibrary(structuredClone(copy)), copy)
})

test('rejects untrusted set files and snapshots without changing the user library', () => {
  const lib = fresh()
  const good = snapshot(current(lib))
  const file = JSON.parse(exportSet(good))
  for (const raw of [
    '', '{', '[]', 'null', ' '.repeat(MAX_SET_BYTES) + JSON.stringify(file), 'Ж'.repeat(MAX_SET_BYTES / 2 + 1),
    JSON.stringify({ ...file, settings: { ...good.settings, fontSize: -1 } }),
    JSON.stringify({ ...file, settings: { ...good.settings, filename: 'file.utx' } }),
    JSON.stringify({ ...file, path: '../file.utx' }), JSON.stringify({ ...file, version: setVersion + 1 }),
    JSON.stringify({ ...file, format: 'other' }), JSON.stringify({ ...file, enabled: 1 }),
    JSON.stringify({ ...file, ['__proto__']: {} }),
  ]) assert.throws(() => importSet(lib, raw))
  assert.throws(() => recover(lib, { ...good, id: '' }))
  assert.throws(() => parseSnapshot({ ...good, file: '' }))
  for (const name of ['', ' ', 'основной', 'x'.repeat(65), 'a\nb', 'x\u202e']) {
    assert.throws(() => create(lib, name))
  }
  const joined = create(lib, 'Й')
  assert.throws(() => rename(joined, lib.active, 'и\u0306'))
  assert.equal(lib.sets.length, 1)
})

test('storage validation rehydrates history and detects corrupt selections, IDs and version records', () => {
  const a = fresh()
  const b = edit(a, current(a).settings, true)
  const raw = structuredClone(b)
  assert.deepEqual(parseLibrary(raw), b)
  const s = current(raw)
  for (const value of [
    null, {}, { ...raw, active: 'missing' }, { ...raw, sets: [] },
    { ...raw, sets: [s, { ...s, name: 'another' }] },
    { ...raw, sets: [s, { ...s, id: current(fresh()).id }] },
    { ...raw, sets: [{ ...s, updated: NaN }] },
    { ...raw, sets: [{ ...s, history: [{ ...s.history[0], settings: {} }] }] },
  ]) assert.throws(() => parseLibrary(value))
})
