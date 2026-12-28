import type { GameLanguage } from '../game-language.ts'
import { catalogue, messageById, styleNames, type Style, type MessageEvent } from './catalogue.ts'
import { allPresetNames, hasShortVariant, isPreset, type MessagePreset } from './profiles.ts'
import type { Localized, Position } from './reference.ts'

// Missing options inherit. A setting for one game language never supplies
// the text of the other one, even when the website uses that language.
type Translation = Partial<Localized>
interface ScreenOptions {
  readonly enabled?: boolean
  readonly text?: Translation
  readonly position?: Position
  readonly duration?: number
  readonly speed?: 0 | 1
}
interface Options {
  readonly color?: string
  readonly short?: boolean
}
export interface GroupSettings extends Options {
  readonly group: Style
  readonly screen?: boolean
}
export interface EventSettings extends Options {
  readonly id: number
  readonly message?: Translation
  readonly screen?: boolean | ScreenOptions
}
export interface MessageOverrides {
  readonly groups?: readonly GroupSettings[]
  readonly events?: readonly EventSettings[]
}
// A DAT operation takes exactly one preset. Other presets belong to the set,
// never to the worker request or the per-file recovery journal.
export interface MessageSettings extends MessageOverrides {
  readonly preset: MessagePreset
  readonly overrides?: never
}
export interface MessagePresets {
  readonly preset: MessagePreset
  readonly overrides?: Readonly<Partial<Record<MessagePreset,MessageOverrides>>>
  readonly groups?: never
  readonly events?: never
}

function invalid(field: string): never {
  throw new TypeError('Invalid system message setting: ' + field)
}

export function checkLanguage(language: GameLanguage) {
  if (language !== 'ru' && language !== 'en') invalid('language')
}

function object(value: unknown, fields: readonly string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype)
    invalid(fields[0]!)
  for (const key of Reflect.ownKeys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key)!
    if (typeof key !== 'string' || !fields.includes(key) || !d.enumerable || !('value' in d) || d.value === undefined)
      invalid(String(key))
  }
}

function list(value: unknown, limit: number) {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > limit || Reflect.ownKeys(value).length !== value.length + 1)
    invalid('list')
  return Array.from({ length: value.length }, (_, i): unknown => {
    const d = Object.getOwnPropertyDescriptor(value, i)
    if (!d?.enumerable || !('value' in d)) invalid('list item')
    return d.value
  })
}

// All editable templates use indexed $sN and $cN. Preserve case, index and
// repetitions. A shorter screen notification may omit, but not invent, slots.
function translation(value: unknown, entry: MessageEvent, screen: boolean) {
  object(value, ['ru', 'en'])
  if (!Object.keys(value).length) invalid('translation')
  for (const lang of ['ru', 'en'] as const) {
    const text = value[lang]
    if (text === undefined) continue
    const where = entry.id + ':' + lang
    if (typeof text !== 'string' || !text.trim() || text.length > (screen ? 120 : 512) ||
        /[\u0000-\u001f\u007f-\u009f\u2028\u2029\ud800-\udfff]/u.test(text)) invalid(where)
    const slots = [...entry.original[lang].matchAll(/\$[sc][1-9]\d*/g)].map(m => m[0])
    for (const token of text.match(/\$[sc][1-9]\d*|\$/g) ?? []) {
      const i = slots.indexOf(token)
      if (i === -1) invalid(where + ' ' + token)
      slots.splice(i, 1)
    }
    if (!screen && slots.length) invalid(where + ' missing ' + slots.join(', '))
  }
}

function options(row: Record<string, unknown>) {
  if (row.color !== undefined && (typeof row.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(row.color))) invalid('color')
  if (row.short !== undefined && typeof row.short !== 'boolean') invalid('short')
}

function validateEvent(row: Record<string, unknown>, entry: MessageEvent) {
  options(row)
  if (row.short !== undefined && !hasShortVariant(entry)) invalid('short: ' + entry.id)
  if (row.message !== undefined) translation(row.message, entry, false)
  const screen = row.screen
  if (screen === undefined) return
  if (!entry.suggestion && !entry.native) invalid('screen: ' + entry.id)
  if (typeof screen === 'boolean') return
  object(screen, ['position', 'duration', 'speed', 'text', 'enabled'])
  if (!Object.keys(screen).length) invalid('screen')
  if (screen.enabled !== undefined && typeof screen.enabled !== 'boolean') invalid('enabled')
  for (const [field, max] of [['position',8], ['duration',60]] as const) {
    const n = screen[field]
    if (n !== undefined && (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > max)) invalid(field)
  }
  if (screen.speed !== undefined && screen.speed !== 0 && screen.speed !== 1) invalid('speed')
  if (screen.text !== undefined) translation(screen.text, entry, true)
}

export function parseSettings(value: unknown): MessageSettings {
  object(value, ['preset', 'groups', 'events'])
  if (!isPreset(value.preset)) invalid('preset')
  const groups = new Set<string>()
  for (const row of list(value.groups, styleNames.length)) {
    object(row, ['group', 'color', 'short', 'screen'])
    const name = row.group
    if (typeof name !== 'string' || !styleNames.some(s => s === name) || groups.has(name)) invalid('group')
    groups.add(name)
    options(row)
    if (row.screen !== undefined && typeof row.screen !== 'boolean') invalid('screen')
  }
  const ids = new Set<number>()
  for (const row of list(value.events, catalogue.length)) {
    object(row, ['id', 'color', 'short', 'screen', 'message'])
    const entry = typeof row.id === 'number' ? messageById(row.id) : undefined
    if (!entry?.editable || ids.has(entry.id)) invalid('id')
    ids.add(entry.id)
    validateEvent(row, entry)
  }
  // Leave room for the deployment envelope inside the shared 64 KiB journal limit.
  if (new TextEncoder().encode(JSON.stringify(value)).length > 60 * 1024) invalid('size')
  return structuredClone(value) as unknown as MessageSettings
}

// Check every saved preset, not just the visible one. The journal budget
// applies to each deployable configuration, not to their combined size.
export function parsePresets(value: unknown): MessagePresets {
  object(value, ['preset','overrides'])
  if (!isPreset(value.preset)) invalid('preset')
  if (value.overrides === undefined) return {preset:value.preset}
  object(value.overrides,allPresetNames)
  const overrides:Partial<Record<MessagePreset,MessageOverrides>> = {}
  for (const preset of allPresetNames) {
    const data = value.overrides[preset]
    if (data === undefined) continue
    object(data,['events','groups'])
    const {preset: _preset, ...edits} = parseSettings({preset,...data})
    overrides[preset] = edits
  }
  return {preset:value.preset,overrides}
}
