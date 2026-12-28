import { failure } from '../messages.ts'

export const markerParts = ['ring', 'arrows', 'glow', 'flash'] as const
export type MarkerPart = typeof markerParts[number]
export const markerPresets = [
  'standard', 'orbit', 'compass', 'lunar', 'lotus', 'rune', 'pulse', 'eclipse',
  'frost', 'flame', 'laurel', 'vortex', 'blades', 'moth', 'beacon', 'seraph',
] as const
export type MarkerPreset = typeof markerPresets[number]
export const markerLimits = { brightness: [0, 180], size: [55, 110], glow: [0, 160], flash: [0, 150] } as const
export type MarkerSlider = keyof typeof markerLimits
export type MarkerSettings = {
  preset: MarkerPreset
  colors: Record<MarkerPart, string | null>
  visible: Record<MarkerPart, boolean>
} & Record<MarkerSlider, number>

export const markerDefaults: MarkerSettings = Object.freeze({
  preset: 'standard',
  colors: Object.freeze({ ring: null, arrows: null, glow: null, flash: null }),
  visible: Object.freeze({ ring: true, arrows: true, glow: true, flash: true }),
  brightness: 100, size: 100, glow: 100, flash: 100,
})
export function standardMarker(s: MarkerSettings) {
  return s.preset === 'standard' && s.brightness === 100 && s.size === 100 && s.glow === 100 && s.flash === 100 &&
    markerParts.every(k => s.visible[k] && s.colors[k] === null)
}

function invalid(): never {
  throw failure('Неверные настройки метки перемещения.', 'Invalid movement marker settings.')
}
function shape(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== keys.length) invalid()
  for (const key of keys) {
    const d = Object.getOwnPropertyDescriptor(value, key)
    if (!d?.enumerable || !('value' in d)) invalid()
  }
  return value as Record<string, unknown>
}
export function parseMarker(value: unknown): MarkerSettings {
  const s = shape(value, Object.keys(markerDefaults))
  const colors = shape(s.colors, markerParts), visible = shape(s.visible, markerParts)
  const preset = markerPresets.find(p => p === s.preset)
  if (!preset) invalid()
  const result: MarkerSettings = { ...markerDefaults, preset, colors: { ...markerDefaults.colors }, visible: { ...markerDefaults.visible } }
  for (const part of markerParts) {
    const color = colors[part], on = visible[part]
    if (typeof on !== 'boolean') invalid()
    if (color !== null && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) invalid()
    result.colors[part] = color?.toUpperCase() ?? null
    result.visible[part] = on
  }
  for (const key of Object.keys(markerLimits) as MarkerSlider[]) {
    const v = s[key], [lo, hi] = markerLimits[key]
    if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) invalid()
    result[key] = v
  }
  return result
}
