import { failure } from '../messages.ts'

export const themePresets = ['standard', 'moon', 'graphite', 'obsidian', 'arcana', 'bastion', 'elysium'] as const
export type ThemePreset = typeof themePresets[number]
export const coreGroups = ['windows', 'controls', 'radar', 'shortcuts', 'inventory', 'hud'] as const
export const scrydeGroups = ['community', 'services', 'achievements', 'exchange', 'olympiad', 'special'] as const
export const themeGroups = [...coreGroups, ...scrydeGroups] as const
export type ThemeGroup = typeof themeGroups[number]
export const colorKeys = ['panel', 'trim', 'accent', 'decor', 'button', 'slot'] as const
export type ColorKey = typeof colorKeys[number]
const oldOpacity = ['panel', 'radar', 'shortcuts', 'slot'] as const
export const opacityKeys = ['panel', 'chat', 'hud', 'tracks', 'shortcuts', 'cells', 'slot', 'radar', 'tips'] as const
export type OpacityKey = typeof opacityKeys[number]

export type ThemeStyle = {
  readonly colors: Readonly<Record<ColorKey, string | null>>
  readonly opacity: Readonly<Record<OpacityKey, number>>
}
export type ThemeSettings = {
  readonly preset: ThemePreset
  readonly styles: Readonly<Record<ThemePreset, ThemeStyle>>
  readonly groups: Readonly<Record<ThemeGroup, boolean>>
}

function record<K extends string, V>(keys: readonly K[], value: (key: K) => V): Readonly<Record<K, V>> {
  const result = {} as Record<K, V>
  for (const key of keys) result[key] = value(key)
  return Object.freeze(result)
}

export const styleDefaults: ThemeStyle = Object.freeze({
  colors: record(colorKeys, () => null),
  opacity: record(opacityKeys, () => 100),
})
export const themeDefaults: ThemeSettings = Object.freeze({
  preset: 'standard',
  styles: record(themePresets, () => styleDefaults),
  groups: record(themeGroups, () => true),
})

const invalid = () => failure('Неверные настройки темы окон.', 'Invalid window theme settings.')
function fields(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype ||
      Reflect.ownKeys(value).length !== keys.length || keys.some(k => {
        const d = Object.getOwnPropertyDescriptor(value, k)
        return !d?.enumerable || !('value' in d)
      })) throw invalid()
  return value as Record<string, unknown>
}

function parseStyle(value: unknown, schema: 8 | 9): ThemeStyle {
  const s = fields(value, ['colors', 'opacity'])
  const colors = fields(s.colors, colorKeys)
  const opacity = fields(s.opacity, schema === 8 ? oldOpacity : opacityKeys)
  return Object.freeze({
    colors: record(colorKeys, key => {
      const color = colors[key]
      if (color === null) return null
      if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw invalid()
      return color.toUpperCase()
    }),
    opacity: record(opacityKeys, key => {
      // Preserve the actual presentation of older sets (including history):
      // previously all secondary panels inherited the common window opacity.
      const inherited = key === 'cells' ? 'shortcuts' : 'panel'
      const n = schema === 8 && !Object.hasOwn(opacity, key) ? opacity[inherited] : opacity[key]
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 100) throw invalid()
      return n
    }),
  })
}

export function parseTheme(value: unknown, schema: 8 | 9 | 10 = 10): ThemeSettings {
  const s = fields(value, ['preset', 'styles', 'groups'])
  const preset = themePresets.find(p => p === s.preset)
  if (!preset) throw invalid()
  const styles = fields(s.styles, themePresets)
  const groups = fields(s.groups, schema < 10 ? coreGroups : themeGroups)
  return Object.freeze({
    preset,
    styles: record(themePresets, key => parseStyle(styles[key], schema === 8 ? 8 : 9)),
    groups: record(themeGroups, key => {
      // Migrating a saved set must not silently expand the file write scope.
      if (schema < 10 && !Object.hasOwn(groups, key)) return false
      const on = groups[key]
      if (typeof on !== 'boolean') throw invalid()
      return on
    }),
  })
}

export function standardTheme(settings: ThemeSettings) {
  const style = settings.styles[settings.preset]
  return settings.preset === 'standard' && colorKeys.every(k => style.colors[k] === null) &&
    opacityKeys.every(k => style.opacity[k] === 100)
}
