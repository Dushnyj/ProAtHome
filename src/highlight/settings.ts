import { failure } from '../messages.ts'
import { skillDefaults } from './skill.ts'
import {
  activationDefaults, activationDesigns, validateActivation, type ActivationDesign, type ActivationSettings,
} from './activation.ts'
import {
  persistentDefaults, persistentDesigns, validatePersistent, type PersistentDesign, type PersistentSettings,
} from './persistent.ts'

export const tracks = ['silver', 'gold', 'shot', 'flash'] as const
export type Track = typeof tracks[number]
export type Design = PersistentDesign | ActivationDesign
export type Preset = 'standard' | 'off' | Design
export type Style = PersistentSettings | ActivationSettings
export type TrackSettings = {
  enabled: boolean
  preset: Preset
  styles: Partial<Record<Design, Style>>
}
export type HighlightSettings = Record<Track, TrackSettings>

const scopes = {
  cooldown: ['silver', 'gold'], vitality: ['shot', 'flash'],
} as const
export const tracksFor = (file: keyof typeof scopes): readonly Track[] => scopes[file]
// The engine and the v12 wire format still understand ToggleEffectG. It is
// not a user-facing effect or an owner of a texture in a studio build.
export const studioTracks = ['silver', 'shot', 'flash'] as const satisfies readonly Track[]
export type StudioTrack = typeof studioTracks[number]
const studioScopes = {
  cooldown: ['silver'], vitality: scopes.vitality,
} as const satisfies Record<keyof typeof scopes, readonly StudioTrack[]>
export const studioTracksFor = (file: keyof typeof scopes): readonly StudioTrack[] => studioScopes[file]
const slots = ['standard', 'off', ...persistentDesigns] as const
const flashes = ['standard', 'off', ...activationDesigns] as const
export const presetsFor = (track: Track): readonly Preset[] => track === 'flash' ? flashes : slots
export const isStandardTrack = (entry: TrackSettings) => entry.preset === 'standard'
const initial = () => Object.freeze({ enabled: false, preset: 'standard' as const, styles: Object.freeze({}) })
export const highlightDefaults: HighlightSettings = Object.freeze({
  silver: initial(), gold: initial(), shot: initial(), flash: initial(),
})

function invalid(): never {
  throw failure('Неверные настройки подсветки умений и зарядов.', 'Invalid skill and shot highlight settings.')
}

export function styleDefault(track: Track, design: Design): Style {
  // "glint" has two distinct schemas. The track, not the name alone,
  // determines whether the texture is a one-shot or a persistent frame.
  if (track === 'flash') {
    const key = activationDesigns.find(k => k === design)
    return key ? activationDefaults(key) : invalid()
  }
  const key = persistentDesigns.find(k => k === design)
  if (track === 'silver' && key) return skillDefaults(key)
  return key ? persistentDefaults(key, track === 'shot' ? 26 : 32) : invalid()
}

export function styleFor(track: Track, entry: TrackSettings): Style | null {
  const name = entry.preset
  if (name === 'standard' || name === 'off') return null
  return entry.styles[name] ?? styleDefault(track, name)
}

// Closed schemas at every level, including inactive presets. Do not invoke
// accessors or accept keys inherited from a prototype as serialized settings.
function fields(value: unknown, keys: readonly string[], sparse = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid()
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) invalid()
  const names = Reflect.ownKeys(value)
  if (!sparse && names.length !== keys.length) invalid()
  for (const key of names) {
    const d = Object.getOwnPropertyDescriptor(value, key)
    if (typeof key !== 'string' || !keys.includes(key) || !d?.enumerable || !('value' in d)) invalid()
  }
  return value as Record<string, unknown>
}

function parseStyle(track: Track, design: Design, value: unknown): Style | undefined {
  const template = styleDefault(track, design)
  const source = fields(value, Object.keys(template))
  if (source.design !== design) invalid()
  let changed = false
  const style = Object.fromEntries(Object.entries(template).map(([key, original]) => {
    let v = source[key]
    if (key === 'color' || key === 'accent' || key === 'keyline') {
      if (!(key === 'keyline' && v === null)) {
        if (typeof v !== 'string' || !/^#[\da-f]{6}$/i.test(v)) invalid()
        v = v.toUpperCase()
      }
    } else if (typeof v !== typeof original) invalid()
    if (v !== original) changed = true
    return [key, v]
  })) as Style
  try {
    if ('inward' in style) validateActivation(style)
    else validatePersistent(style, track === 'shot' ? 26 : 32)
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) invalid()
    throw error
  }
  // Prune unmodified styles. Returning a slider to its default must leave
  // the same portable file (and undo history) as never touching it.
  return changed ? Object.freeze(style) : undefined
}

export function parseTrack(track: Track, value: unknown): TrackSettings {
  const raw = fields(value, ['enabled', 'preset', 'styles'])
  if (typeof raw.enabled !== 'boolean') invalid()
  const preset = presetsFor(track).find(k => k === raw.preset)
  if (!preset) invalid()
  const designs = track === 'flash' ? activationDesigns : persistentDesigns
  const source = fields(raw.styles, designs, true)
  const styles: TrackSettings['styles'] = {}
  for (const key of designs) if (Object.hasOwn(source, key)) {
    const style = parseStyle(track, key, source[key])
    if (style) styles[key] = style
  }
  return Object.freeze({ enabled: raw.enabled, preset, styles: Object.freeze(styles) })
}

export function parseHighlights(value: unknown): HighlightSettings {
  const raw = fields(value, tracks)
  return Object.freeze({
    silver: parseTrack('silver', raw.silver), gold: parseTrack('gold', raw.gold),
    shot: parseTrack('shot', raw.shot), flash: parseTrack('flash', raw.flash),
  })
}

export function changeStyle(track: Track, entry: TrackSettings, style: Style): TrackSettings {
  return parseTrack(track, { ...entry, styles: { ...entry.styles, [style.design]: style } })
}
