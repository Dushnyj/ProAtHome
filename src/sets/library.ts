import { failure } from '../messages.ts'
import { triggerDefaults, parseTriggers, sameTriggers, type TriggerSettings } from '../triggers/settings.ts'
import type { MessagePresets, MessageSettings } from '../system-messages/settings.ts'
import { compareMessages, messageDefaults, storedMessages, updateMessages } from './messages.ts'
import { macroDefaults, parseMacros, sameMacros, type MacroSettings } from '../macro-icons/settings.ts'
import { parseSkillIcons, sameSkillIcons, skillIconDefaults, type SkillIconSettings } from '../skill-icons/settings.ts'
import { barDefaults, barsDefaults, groups, parseBars, stats, type Bar, type BarsSettings, type Stat } from '../bars/settings.ts'
import { defaults, readSettings, type Settings } from '../cooldown/settings.ts'
import { highlightDefaults, parseHighlights, presetsFor, styleDefault, studioTracks, tracks, type HighlightSettings } from '../highlight/settings.ts'
import { markerDefaults, markerLimits, markerParts, parseMarker, type MarkerSettings, type MarkerSlider } from '../marker/settings.ts'
import { parseTargets, states, targetDefaults, untouchedTargets, type Indicator, type TargetSettings } from '../targets/settings.ts'
import { colorKeys, opacityKeys, parseTheme, themeDefaults, themeGroups, themePresets, type ThemeSettings } from '../theme/settings.ts'

interface Configuration {
  readonly settings: Settings
  readonly enabled: boolean
  readonly targets: TargetSettings
  readonly targetsEnabled: boolean
  readonly bars: BarsSettings
  readonly barsEnabled: boolean
  readonly theme: ThemeSettings
  readonly themeEnabled: boolean
  readonly marker: MarkerSettings
  readonly markerEnabled: boolean
  readonly highlights: HighlightSettings
  readonly highlightsEnabled: boolean
  readonly skillIcons: SkillIconSettings
  readonly skillIconsEnabled: boolean
  readonly macros: MacroSettings
  readonly macrosEnabled: boolean
  readonly triggers: TriggerSettings
  readonly triggersEnabled: boolean
  readonly systemMessages: MessagePresets
  readonly systemMessagesEnabled: boolean
}

export interface Snapshot extends Configuration {
  readonly id: string
  readonly name: string
}
export interface Version extends Configuration {
  readonly at: number
}
export interface Outfit extends Snapshot {
  readonly updated: number
  readonly history: readonly Version[]
}
export interface Library {
  readonly active: string
  readonly sets: readonly Outfit[]
}

const format = 'pro-at-home/set'
export const version = 17
type Schema = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | typeof version
type StoredSnapshot = Snapshot & { readonly version: typeof version }
const MAX_VERSIONS = 20
const MAX_NAME = 64
const settingKeys = Object.keys(defaults) as (keyof Settings)[]
const indicatorKeys = Object.keys(targetDefaults.normal) as (keyof Indicator)[]
const barKeys = Object.keys(barDefaults) as (keyof Bar)[]
const markerSliders = Object.keys(markerLimits) as MarkerSlider[]
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/

function fields(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Reflect.ownKeys(value).length !== keys.length || keys.some(k => {
        const property = Object.getOwnPropertyDescriptor(value, k)
        return !property?.enumerable || !('value' in property)
      })) {
    throw failure('Неверный состав полей набора.', 'Invalid set fields.')
  }
  return value as Record<string, unknown>
}

// v3 adds targets; v4 selects an icon per state; v5 retires indicator glow.
// v6 adds bar settings; v7 adds the independent vitality bar; v8 adds window themes.
// v9 splits opacity controls. v10 adds opt-in Scryde groups. v11 adds a separate movement marker.
// v12 adds four independently enabled highlight tracks with per-preset settings.
// v13 stores optional RGBA replacements for exact skill ranks and talent cards.
// v14 adds independent macro slots without changing the meaning of older artwork.
// v15 adds trigger families with independent level selections and shared-ID approval.
// v16 adds system message presets and bilingual chat and notification overrides.
// v17 scopes those overrides to their selected preset, including old versions.
export function supported(value: unknown): value is Schema {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= version
}

function configKeys(schema: Schema) {
  const keys = ['settings', 'enabled']
  if (schema >= 3) keys.push('targets', 'targetsEnabled')
  if (schema >= 6) keys.push('bars', 'barsEnabled')
  if (schema >= 8) keys.push('theme', 'themeEnabled')
  if (schema >= 11) keys.push('marker', 'markerEnabled')
  if (schema >= 12) keys.push('highlights', 'highlightsEnabled')
  if (schema >= 13) keys.push('skillIcons', 'skillIconsEnabled')
  if (schema >= 14) keys.push('macros', 'macrosEnabled')
  if (schema >= 15) keys.push('triggers', 'triggersEnabled')
  if (schema >= 16) keys.push('systemMessages', 'systemMessagesEnabled')
  return keys
}

function configuration(raw: Partial<Record<keyof Configuration, unknown>>, schema: Schema = version): Configuration {
  const { settings, enabled } = raw
  if (typeof enabled !== 'boolean') throw failure(
    'Не указан режим перезарядки.',
    'Specify whether the cooldown mod is enabled.')
  const targetsEnabled = schema >= 3 ? raw.targetsEnabled : false
  if (typeof targetsEnabled !== 'boolean') throw failure(
    'Не указан режим индикаторов цели.',
    'Specify whether the target indicators mod is enabled.')
  const barsEnabled = schema >= 6 ? raw.barsEnabled : false
  if (typeof barsEnabled !== 'boolean') throw failure(
    'Не указан режим полосок HP / MP / CP / Опыт.',
    'Specify whether the HP / MP / CP / XP bars mod is enabled.')
  const themeEnabled = schema >= 8 ? raw.themeEnabled : false
  if (typeof themeEnabled !== 'boolean') throw failure(
    'Не указан режим темы окон.',
    'Specify whether the window theme mod is enabled.')
  const markerEnabled = schema >= 11 ? raw.markerEnabled : false
  if (typeof markerEnabled !== 'boolean') throw failure(
    'Не указан режим метки перемещения.',
    'Specify whether the movement marker mod is enabled.')
  const skillIconsEnabled = schema >= 13 ? raw.skillIconsEnabled : false
  if (typeof skillIconsEnabled !== 'boolean') throw failure(
    'Не указан режим иконок умений.',
    'Specify whether skill icons are enabled.')
  const macrosEnabled = schema >= 14 ? raw.macrosEnabled : false
  if (typeof macrosEnabled !== 'boolean') throw failure(
    'Не указан режим иконок макросов.',
    'Specify whether macro icons are enabled.')
  const triggersEnabled = schema >= 15 ? raw.triggersEnabled : false
  if (typeof triggersEnabled !== 'boolean') throw failure(
    'Не указан режим триггеров.',
    'Specify whether triggers are enabled.')
  const systemMessagesEnabled = schema >= 16 ? raw.systemMessagesEnabled : false
  if (typeof systemMessagesEnabled !== 'boolean') throw failure(
    'Укажите, включены ли системные сообщения.',
    'Specify whether system messages are enabled.')
  const highlightsEnabled = schema >= 12 ? raw.highlightsEnabled : false
  if (typeof highlightsEnabled !== 'boolean') throw failure(
    'Не указан режим подсветки умений и зарядов.',
    'Specify whether skill and shot highlights are enabled.')
  let targets = schema === 1 || schema === 2 ? untouchedTargets :
    parseTargets(raw.targets, schema === 3 || schema === 4 ? schema : 5)
  // Only fully untouched, disabled v3 records opt into preserving external icons.
  // Keep even inactive user choices such as a custom stroke color.
  if (schema === 3 && !targetsEnabled &&
      states.every(state => indicatorKeys.every(key => targets[state][key] === targetDefaults[state][key]))) {
    targets = untouchedTargets
  }
  const marker = schema >= 11 ? parseMarker(raw.marker) : markerDefaults
  const parsed = schema >= 12 ? parseHighlights(raw.highlights) : highlightDefaults
  // Keep old preset settings for round trips, but importing an old set must
  // never enable an invisible track. An intentionally empty editor stays on.
  const highlights = parsed.gold.enabled
    ? Object.freeze({ ...parsed, gold: Object.freeze({ ...parsed.gold, enabled: false }) })
    : parsed
  const retiredOnly = parsed.gold.enabled && !studioTracks.some(k => parsed[k].enabled)
  const skillIcons = schema >= 13 ? parseSkillIcons(raw.skillIcons) : skillIconDefaults
  const macros = schema >= 14 ? parseMacros(raw.macros) : macroDefaults
  const triggers = schema >= 15 ? parseTriggers(raw.triggers) : triggerDefaults
  const systemMessages = schema >= 16 ? storedMessages(raw.systemMessages,schema === 16) : messageDefaults
  checkSetSize(skillIcons, macros, triggers, systemMessages)
  Object.freeze(marker.colors)
  Object.freeze(marker.visible)
  return {
    settings: Object.freeze(readSettings(settings, schema === 1 ? 1 : 2)), enabled,
    targets, targetsEnabled,
    bars: schema >= 6 ? parseBars(raw.bars, schema === 6 ? 6 : 7) : barsDefaults, barsEnabled,
    theme: schema >= 8 ? parseTheme(raw.theme, schema === 8 ? 8 : schema === 9 ? 9 : 10) : themeDefaults, themeEnabled,
    marker: Object.freeze(marker), markerEnabled,
    highlights, highlightsEnabled: highlightsEnabled && !retiredOnly,
    skillIcons, skillIconsEnabled, macros, macrosEnabled, triggers, triggersEnabled,
    systemMessages, systemMessagesEnabled,
  }
}

function title(value: unknown): string {
  if (typeof value !== 'string' || /[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(value)) {
    throw failure('Недопустимые символы в названии набора.', 'The set name contains invalid characters.')
  }
  const clean = value.normalize('NFC').trim()
  if (!clean || Array.from(clean).length > MAX_NAME) throw failure(
    'Название набора: от 1 до 64 символов.',
    'The set name must be 1 to 64 characters long.')
  return clean
}

function stamp(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 8.64e15) {
    throw failure('Неверная дата изменения набора.', 'Invalid set modification date.')
  }
  return value
}

function readSnapshot(item: Record<string, unknown>, schema: Schema): Snapshot {
  if (typeof item.id !== 'string' || !uuid.test(item.id)) throw failure(
    'Неверный идентификатор набора.',
    'Invalid set ID.')
  return Object.freeze({ id: item.id, name: title(item.name), ...configuration(item, schema) })
}

/** Only the applied state may cross the deployment boundary. Never send the edit history. */
export function snapshot(item: Snapshot): StoredSnapshot {
  return storedSnapshot({ ...item }, version)
}

function storedSnapshot(raw: Record<string, unknown>, schema: Schema): StoredSnapshot {
  return Object.freeze({ version, ...readSnapshot(raw, schema) })
}

// Do not rewrite journal bytes (they are checksummed). Normalize only on read.
export function parseSnapshot(value: unknown): StoredSnapshot {
  // The first journal format had no version field.
  const tag = value && typeof value === 'object' ? Object.getOwnPropertyDescriptor(value, 'version') : undefined
  const schema: unknown = tag ? tag.value : 1
  if (!supported(schema)) throw failure(
    'Версия снимка набора не поддерживается.',
    'Unsupported set snapshot version.')
  const keys = ['id', 'name', ...configKeys(schema)]
  if (schema !== 1) keys.push('version')
  return storedSnapshot(fields(value, keys), schema)
}

function library(active: string, sets: Outfit[]): Library {
  return Object.freeze({ active, sets: Object.freeze(sets) })
}

// Exact fingerprint of the original editor's sample configuration, including hidden fields.
// Only the unversioned browser store used this as its initial value, never the JSON format.
const legacyDemo: Settings = {
  ...defaults,
  style: 'outline', direction: 'clockwise', shadeColor: '#050910', shadeOpacity: 47, fade: true,
  outlineColor: '#29EBFF', thickness: 2, nearReady: true, nearColor: '#52FFB5',
  numbers: 'elapsed', textColor: '#FFFFFF', fontSize: 7, position: 'bottom-right',
  percent: false, stroke: true, strokeColor: '#050910', shadow: false, inset: 3,
  finish: 'glow', finishColor: '#52FFB5', intensity: 90,
}

export function migrateDemoDefaults(lib: Library): Library {
  const sets = lib.sets.map(item => {
    if (item.enabled || item.history.length || !settingKeys.every(k => item.settings[k] === legacyDemo[k])) return item
    return Object.freeze({ ...item, settings: defaults })
  })
  return sets.some((s, i) => s !== lib.sets[i]) ? library(lib.active, sets) : lib
}

/** Validate persisted records instead of treating corrupt data as an empty collection. */
export function parseLibrary(value: unknown, schema: Schema = version): Library {
  const { active, sets } = fields(value, ['active', 'sets'])
  if (typeof active !== 'string' || !Array.isArray(sets)) throw failure(
    'Повреждены данные наборов.',
    'The saved sets are corrupt.')
  const ids = new Set<string>(), names = new Set<string>()
  const keys = configKeys(schema)
  const restored = Array.from(sets, item => {
    const raw = fields(item, ['id', 'name', ...keys, 'updated', 'history'])
    const info = readSnapshot(raw, schema)
    const key = info.name.toLowerCase()
    if (ids.has(info.id) || names.has(key)) throw failure('Обнаружен дубликат набора.', 'Duplicate set detected.')
    ids.add(info.id)
    names.add(key)
    if (!Array.isArray(raw.history) || raw.history.length > MAX_VERSIONS) throw failure(
      'Повреждена история набора.',
      'The set history is corrupt.')
    const history = Array.from(raw.history, entry => {
      const row = fields(entry, ['at', ...keys])
      return Object.freeze({ at: stamp(row.at), ...configuration(row, schema) })
    })
    return Object.freeze({ ...info, updated: stamp(raw.updated), history: Object.freeze(history) })
  })
  if (!ids.has(active)) throw failure('Нет выбранного набора.', 'No set selected.')
  return library(active, restored)
}

function find(lib: Library, id: string) {
  const result = lib.sets.find(s => s.id === id)
  if (!result) throw failure('Набор не найден.', 'Set not found.')
  return result
}

export function current(lib: Library) {
  return find(lib, lib.active)
}

function unique(lib: Library, value: string, auto: boolean, except?: string) {
  const name = title(value)
  const used = new Set(lib.sets.filter(s => s.id !== except).map(s => s.name.toLowerCase()))
  if (!used.has(name.toLowerCase())) return name
  if (!auto) throw failure('Набор с таким названием уже есть.', 'A set with this name already exists.')
  for (let n = 2; ; n++) {
    const suffix = ' (' + n + ')'
    const candidate = Array.from(name).slice(0, MAX_NAME - suffix.length).join('').trimEnd() + suffix
    if (!used.has(candidate.toLowerCase())) return candidate
  }
}

function outfit(name: string, config: Configuration): Outfit {
  return Object.freeze({ id: crypto.randomUUID(), name, ...config, updated: Date.now(), history: Object.freeze([]) })
}

export function fresh(): Library {
  const first = outfit('Основной', initial(defaults, false))
  return library(first.id, [first])
}

function initial(settings: Settings, enabled: boolean): Configuration {
  return {
    settings, enabled, targets: untouchedTargets, targetsEnabled: false, bars: barsDefaults, barsEnabled: false,
    theme: themeDefaults, themeEnabled: false,
    marker: markerDefaults, markerEnabled: false,
    highlights: highlightDefaults, highlightsEnabled: false,
    skillIcons: skillIconDefaults, skillIconsEnabled: false,
    macros: macroDefaults, macrosEnabled: false,
    triggers: triggerDefaults, triggersEnabled: false,
    systemMessages: messageDefaults, systemMessagesEnabled: false,
  }
}

export function create(lib: Library, name: string, settings: Settings = defaults, enabled = false): Library {
  return add(lib, name, initial(settings, enabled))
}

function add(lib: Library, name: string, config: Configuration): Library {
  const next = outfit(unique(lib, name, false), configuration(config))
  return library(next.id, [...lib.sets, next])
}

export function duplicate(lib: Library, id: string, name?: string): Library {
  const source = find(lib, id)
  return add(lib, name ?? unique(lib, source.name, true), source)
}

export function select(lib: Library, id: string): Library {
  const target = find(lib, id)
  return target.id === lib.active ? lib : library(id, [...lib.sets])
}

export function rename(lib: Library, id: string, name: string): Library {
  const old = find(lib, id)
  const next = unique(lib, name, false, id)
  if (next === old.name) return lib
  return library(lib.active, lib.sets.map(s => s === old ? Object.freeze({ ...s, name: next, updated: Date.now() }) : s))
}

export function remove(lib: Library, id: string): Library {
  const target = find(lib, id)
  if (lib.sets.length === 1) throw failure('Нельзя удалить последний набор.', 'You cannot delete the last set.')
  const sets = lib.sets.filter(s => s !== target)
  return library(lib.active === id ? sets[0]!.id : lib.active, sets)
}

// Group consecutive slider/color samples in memory, not across reloads or explicit checkpoints.
interface Gesture {
  key: string
  before: readonly Version[]
}
const gestures = new WeakMap<Library, Gesture>()
export function checkpoint(lib: Library) {
  return gestures.has(lib) ? library(lib.active, [...lib.sets]) : lib
}

// Only a single number or color can start a gesture. Its identity includes
// the target state, so e.g. two different opacity sliders never coalesce.
function changes(a: Configuration, b: Configuration) {
  const keys: (string | undefined)[] = []
  function compare(path: string, before: unknown, after: unknown) {
    if (before !== after) keys.push(typeof after === 'number' || /color$/i.test(path) ? path : undefined)
  }
  compare('enabled', a.enabled, b.enabled)
  compare('targetsEnabled', a.targetsEnabled, b.targetsEnabled)
  compare('barsEnabled', a.barsEnabled, b.barsEnabled)
  compare('themeEnabled', a.themeEnabled, b.themeEnabled)
  compare('markerEnabled', a.markerEnabled, b.markerEnabled)
  compare('highlightsEnabled', a.highlightsEnabled, b.highlightsEnabled)
  compare('skillIconsEnabled', a.skillIconsEnabled, b.skillIconsEnabled)
  compare('macrosEnabled', a.macrosEnabled, b.macrosEnabled)
  compare('triggersEnabled', a.triggersEnabled, b.triggersEnabled)
  compare('systemMessagesEnabled', a.systemMessagesEnabled, b.systemMessagesEnabled)
  compareMessages(a.systemMessages, b.systemMessages, compare)
  // The parser reuses trusted immutable snapshots. Sliders on other pages
  // never walk the pixel data. A rebuilt but equal selection remains a no-op.
  if (!sameSkillIcons(a.skillIcons, b.skillIcons)) keys.push(undefined)
  if (!sameMacros(a.macros, b.macros)) keys.push(undefined)
  if (!sameTriggers(a.triggers, b.triggers)) keys.push(undefined)
  for (const track of tracks) {
    const left = a.highlights[track], right = b.highlights[track]
    const id = 'highlights.' + track + '.'
    compare(id + 'enabled', left.enabled, right.enabled)
    compare(id + 'preset', left.preset, right.preset)
    // Missing styles are the selected track's defaults. Compare their
    // effective values so the first and last samples still form one gesture.
    for (const design of presetsFor(track)) {
      if (design === 'standard' || design === 'off') continue
      const old = left.styles[design], next = right.styles[design]
      if (!old && !next) continue
      const before = old ?? styleDefault(track, design)
      const after = next ?? styleDefault(track, design)
      for (const [k, value] of Object.entries(before)) {
        const color = k === 'accent' || k === 'keyline' ? '.color' : ''
        compare(id + design + '.' + k + color, value, Reflect.get(after, k))
      }
    }
  }
  compare('marker.preset', a.marker.preset, b.marker.preset)
  for (const key of markerSliders) compare('marker.' + key, a.marker[key], b.marker[key])
  for (const part of markerParts) {
    compare('marker.' + part + '.visible', a.marker.visible[part], b.marker.visible[part])
    compare('marker.' + part + '.color', a.marker.colors[part], b.marker.colors[part])
  }
  compare('theme.preset', a.theme.preset, b.theme.preset)
  for (const group of themeGroups) compare('theme.' + group, a.theme.groups[group], b.theme.groups[group])
  // Inactive presets are part of the user's set, not just preview state.
  for (const preset of themePresets) {
    const before = a.theme.styles[preset], after = b.theme.styles[preset]
    for (const k of colorKeys) compare('theme.' + preset + '.' + k + '.color', before.colors[k], after.colors[k])
    for (const k of opacityKeys) compare('theme.' + preset + '.' + k + '.opacity', before.opacity[k], after.opacity[k])
  }
  for (const key of barKeys) compare('vitality.' + key, a.bars.vitality[key], b.bars.vitality[key])
  for (const key of settingKeys) compare(key, a.settings[key], b.settings[key])
  for (const state of states) {
    for (const key of indicatorKeys) compare(state + '.' + key, a.targets[state][key], b.targets[state][key])
  }
  for (const group of groups) {
    if (group !== 'main') compare('linked.' + group, a.bars.linked[group], b.bars.linked[group])
    // Include the detached values even when the group currently follows main.
    const before: Partial<Record<Stat, Bar>> = a.bars[group]
    const after: Partial<Record<Stat, Bar>> = b.bars[group]
    for (const stat of stats[group]) {
      for (const key of barKeys) compare(group + '.' + stat + '.' + key, before[stat]![key], after[stat]![key])
    }
  }
  return keys
}

function change(lib: Library, next: Configuration, manual: boolean) {
  const old = current(lib)
  const changed = changes(old, next)
  if (!changed.length) return lib
  const key = manual && changed.length === 1 ? changed[0] : undefined
  const updated = Date.now()
  const prior = gestures.get(lib)
  const resume = prior && prior.key === key && updated >= old.updated && updated - old.updated <= 1000
  const returned = resume && changes(old.history[0]!, next).length === 0
  let history = old.history
  if (returned) {
    // At the history limit the first sample evicted the oldest version.
    // Returning to the starting point must restore even that last entry.
    history = prior.before
  } else if (!resume) {
    // Keep every mod, but never nest a copy of the item's identity or history.
    const { id: _id, name: _name, history: _history, updated: at, ...config } = old
    const state = Object.freeze({ ...config, at })
    history = Object.freeze([state, ...history].slice(0, MAX_VERSIONS))
  }
  const edited = Object.freeze({ ...old, ...next, updated, history })
  const result = library(old.id, lib.sets.map(s => s === old ? edited : s))
  if (key && !returned) gestures.set(result, resume ? prior : { key, before: old.history })
  return result
}

export function edit(lib: Library, settings: Settings, enabled = current(lib).enabled): Library {
  return change(lib, configuration({ ...current(lib), settings, enabled }), true)
}

export function editTargets(lib: Library, targets: TargetSettings, enabled = current(lib).targetsEnabled): Library {
  return change(lib, configuration({ ...current(lib), targets, targetsEnabled: enabled }), true)
}

export function editBars(lib: Library, bars: BarsSettings, enabled = current(lib).barsEnabled): Library {
  return change(lib, configuration({ ...current(lib), bars, barsEnabled: enabled }), true)
}

export function editTheme(lib: Library, theme: ThemeSettings, enabled = current(lib).themeEnabled): Library {
  return change(lib, configuration({ ...current(lib), theme, themeEnabled: enabled }), true)
}

export function editMarker(lib: Library, marker: MarkerSettings, enabled = current(lib).markerEnabled): Library {
  return change(lib, configuration({ ...current(lib), marker, markerEnabled: enabled }), true)
}

export function editHighlights(lib: Library, highlights: HighlightSettings, enabled = current(lib).highlightsEnabled): Library {
  return change(lib, configuration({ ...current(lib), highlights, highlightsEnabled: enabled }), true)
}

export function editSkillIcons(lib: Library, skillIcons: SkillIconSettings, enabled = current(lib).skillIconsEnabled): Library {
  return change(lib, configuration({ ...current(lib), skillIcons, skillIconsEnabled: enabled }), false)
}

export function editMacros(lib: Library, macros: MacroSettings, enabled = current(lib).macrosEnabled): Library {
  return change(lib, configuration({ ...current(lib), macros, macrosEnabled: enabled }), false)
}

export function editTriggers(lib: Library, triggers: TriggerSettings, enabled?: boolean): Library {
  const item = current(lib)
  const triggersEnabled = enabled ?? (triggers.length > 0 && (!item.triggers.length || item.triggersEnabled))
  return change(lib, configuration({ ...item, triggers, triggersEnabled }), false)
}

export function editSystemMessages(lib: Library, draft: MessageSettings,
  enabled = current(lib).systemMessagesEnabled): Library {
  const systemMessages = updateMessages(current(lib).systemMessages,draft)
  return change(lib, configuration({ ...current(lib), systemMessages, systemMessagesEnabled: enabled }), true)
}

type Switch = { [K in keyof Configuration]: Configuration[K] extends boolean ? K : never }[keyof Configuration]
type Section = Exclude<keyof Configuration, Switch>
const stock = initial(defaults, false)

export function setEnabled(lib: Library, key: Switch, enabled: boolean) {
  return change(lib, configuration({ ...current(lib), [key]: enabled }), false)
}

export function canReset(item: Outfit, key: Section) {
  if (key === 'systemMessages') return !!item.systemMessages.overrides?.[item.systemMessages.preset]
  return changes(item, { ...item, [key]: stock[key] }).length > 0
}

export function resetSection(lib: Library, key: Section) {
  if (key === 'triggers') return editTriggers(lib, triggerDefaults)
  if (key === 'systemMessages') {
    const item = current(lib)
    const systemMessages = updateMessages(item.systemMessages,{preset:item.systemMessages.preset})
    return change(lib,configuration({...item,systemMessages}),false)
  }
  return change(lib, configuration({ ...current(lib), [key]: stock[key] }), false)
}

// Undo belongs to one editor and one set, unlike the persisted whole-set
// versions. Keep only the immutable settings for that section, not other
// editors' artwork. Use the same gesture boundaries as the version history.
export class EditHistory {
  private readonly stacks = new Map<string, Map<Section, Partial<Configuration>[]>>()

  record(key: Section, before: Library, after: Library) {
    const item = current(before), next = current(after)
    if (item.history === next.history) return
    let sections = this.stacks.get(item.id)
    if (!sections) this.stacks.set(item.id, sections = new Map())
    let stack = sections.get(key)
    if (!stack) sections.set(key, stack = [])
    if (gestures.get(before)?.before === next.history) {
      stack.pop()
    } else {
      // Only trigger edits can toggle their switch as a side effect of
      // adding the first or removing the last choice.
      stack.push(key === 'triggers' && item.triggersEnabled !== next.triggersEnabled
        ? { triggers:item.triggers, triggersEnabled:item.triggersEnabled }
        : { [key]:item[key] })
      if (stack.length > MAX_VERSIONS) stack.shift()
    }
  }

  canUndo(lib: Library, key: Section) {
    return !!this.stacks.get(lib.active)?.get(key)?.length
  }

  undo(lib: Library, key: Section) {
    const stack = this.stacks.get(lib.active)?.get(key)
    if (!stack?.length) return lib
    // Revalidate the combined artwork budget before consuming the undo step.
    const next = change(lib, configuration({ ...current(lib), ...stack.at(-1) }), false)
    stack.pop()
    return next
  }

  clear(id: string) { this.stacks.delete(id) }
}

export function restore(lib: Library, id: string, historyIndex: number): Library {
  const version = find(lib, id).history[historyIndex]
  if (!Number.isInteger(historyIndex) || !version) throw failure('Версия набора не найдена.', 'Set version not found.')
  return change(select(lib, id), configuration(version), false)
}

function copyInto(lib: Library, name: string, config: Configuration) {
  return add(lib, unique(lib, name, true), config)
}

export function recover(lib: Library, value: unknown): Library {
  const info = parseSnapshot(value)
  return copyInto(lib, info.name, info)
}

const LEGACY_SET_BYTES = 64 * 1024
export const MAX_SET_BYTES = 8 * 1024 * 1024

// Keep the full legacy allowance for names, scalar settings and other mods.
// Count encoded bytes (including recipes and rank lists) only once per immutable
// object, even when a slider produces dozens of snapshots containing the same art.
type SetPayload = SkillIconSettings | MacroSettings | TriggerSettings | MessagePresets
const encodedBytes = new WeakMap<SetPayload, number>()
function byteSize(value: SetPayload) {
  const known = encodedBytes.get(value)
  if (known !== undefined) return known
  const size = new TextEncoder().encode(JSON.stringify(value)).length
  encodedBytes.set(value, size)
  return size
}

function checkSetSize(skills: SkillIconSettings, macros: MacroSettings, triggers: TriggerSettings, messages: MessagePresets) {
  const images = skills.skills.length || skills.talents.length
  if (!images || (!macros.slots.length && !triggers.length && messages === messageDefaults)) return
  const extra = messages === messageDefaults ? 0 : byteSize(messages)
  if (byteSize(skills) + byteSize(macros) + byteSize(triggers) + extra > MAX_SET_BYTES - LEGACY_SET_BYTES)
    throw failure('Настройки не помещаются в набор размером 8 МиБ.', 'The settings do not fit in the 8 MiB set.')
}

export function exportSet(item: Snapshot): string {
  const { id: _id, ...portable } = snapshot(item)
  // Avoid indentation per level in large targeting lists.
  const compact = portable.skillIcons.skills.length || portable.skillIcons.talents.length ||
    portable.macros.slots.length || portable.triggers.length || portable.systemMessages.overrides
  return JSON.stringify({ format, ...portable }, null, compact ? 0 : 2) + '\n'
}

export function importSet(lib: Library, json: string): Library {
  const bytes = json.length > MAX_SET_BYTES ? json.length : new TextEncoder().encode(json).length
  if (bytes > MAX_SET_BYTES)
    throw failure('Файл набора больше 8 МиБ.', 'The set file exceeds 8 MiB.')
  let input: unknown
  try { input = JSON.parse(json) }
  catch { throw failure('Файл не содержит корректный JSON.', 'The file does not contain valid JSON.') }
  if (!input || typeof input !== 'object' || !('format' in input) || input.format !== format ||
      !('version' in input) || !supported(input.version)) throw failure(
    'Формат или версия набора не поддерживается.',
    'Unsupported set format or version.')
  if (input.version < 13 && bytes > LEGACY_SET_BYTES)
    throw failure('Старый файл набора больше 64 КиБ.', 'The legacy set file exceeds 64 KiB.')
  const raw = fields(input, ['format', 'version', 'name', ...configKeys(input.version)])
  return copyInto(lib, title(raw.name), configuration(raw, input.version))
}
