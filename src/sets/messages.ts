import { allPresetNames, type MessagePreset } from '../system-messages/profiles.ts'
import { parsePresets, parseSettings, type MessageOverrides, type MessagePresets, type MessageSettings } from '../system-messages/settings.ts'

export const messageDefaults: MessagePresets = Object.freeze({ preset: 'standard' })
const trusted = new WeakSet([messageDefaults])

function freeze(value: object) {
  if (Object.isFrozen(value)) return
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object') freeze(child)
  }
  Object.freeze(value)
}

export function messagesFor(book: MessagePresets, preset = book.preset): MessageSettings {
  return {preset,...book.overrides?.[preset]}
}

type Overrides = Partial<Record<MessagePreset,MessageOverrides>>

function put(overrides:Overrides, preset:MessagePreset, draft:MessageOverrides) {
  const groups = draft.groups?.filter(row => Object.keys(row).length > 1)
  const events = draft.events?.filter(row => Object.keys(row).length > 1)
  if (!groups?.length && !events?.length) delete overrides[preset]
  else overrides[preset] = {...(groups?.length && {groups}),...(events?.length && {events})}
}

function store(preset:MessagePreset, overrides:Overrides):MessagePresets {
  const any = Object.keys(overrides).length > 0
  if (!any && preset === 'standard') return messageDefaults
  const settings = {preset,...(any && {overrides})}
  freeze(settings)
  trusted.add(settings)
  return settings
}

// A v16 snapshot had just one flat draft. Its own selector is the only
// evidence of ownership, even when a different preset is active today.
export function storedMessages(raw: unknown, legacy = false):MessagePresets {
  if (legacy) {
    const active = parseSettings(raw)
    const overrides:Overrides = {}
    put(overrides,active.preset,active)
    return store(active.preset,overrides)
  }
  if (raw && typeof raw === 'object' && trusted.has(raw as MessagePresets)) return raw as MessagePresets
  const parsed = parsePresets(raw)
  const overrides:Overrides = {}
  for (const preset of allPresetNames) {
    const edits = parsed.overrides?.[preset]
    if (edits) put(overrides,preset,edits)
  }
  return store(parsed.preset,overrides)
}

// Keep inactive immutable drafts by reference through slider edits and undo.
export function updateMessages(book:MessagePresets, draft:MessageSettings):MessagePresets {
  const overrides = {...storedMessages(book).overrides}
  const next = parseSettings(draft)
  put(overrides,next.preset,next)
  return store(next.preset,overrides)
}

// Use event IDs and group names instead of array indices. Reordering controls
// isn't an edit, and a color drag on a new override starts with its first sample.
function fields(edits: MessageOverrides | undefined) {
  const values = new Map<string, unknown>()
  function visit(path: string, value: object) {
    for (const [key, child] of Object.entries(value)) {
      if (key === 'group' || key === 'id') continue
      if (typeof child === 'object') visit(path + '.' + key, child)
      // These numeric enum values are individual picks, not slider samples.
      else if (key === 'position' || key === 'speed') values.set(path + '.' + key, String(child))
      else values.set(path + '.' + key, child)
    }
  }
  for (const row of edits?.groups ?? []) visit('groups.' + row.group, row)
  for (const row of edits?.events ?? []) visit('events.' + row.id, row)
  return values
}

export function compareMessages(a: MessagePresets, b: MessagePresets,
  compare: (path: string, before: unknown, after: unknown) => void) {
  if (a === b) return
  compare('systemMessages.preset', a.preset, b.preset)
  for (const preset of allPresetNames) {
    const before = a.overrides?.[preset], after = b.overrides?.[preset]
    if (before === after) continue
    const left = fields(before), right = fields(after)
    for (const key of new Set([...left.keys(), ...right.keys()]))
      compare('systemMessages.' + preset + '.' + key, left.get(key), right.get(key))
  }
}
