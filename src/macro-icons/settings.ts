import { failure } from '../messages.ts'
import { parseIconDesign, sameIconDesign, type IconDesign } from '../skill-icons/design.ts'

/** Absent: keep the original file's pixels. Explicit null: replace with the
 * built-in stock icon. A custom icon always carries the final 32×32 RGBA. */
export interface MacroSlot {
  readonly slot: number
  readonly image: string | null
  readonly design?: IconDesign
}
export interface MacroSettings {
  readonly slots: readonly MacroSlot[]
}

export const macroSlotCount = 114
export const macroDefaults: MacroSettings = Object.freeze({ slots: Object.freeze([]) })
const parsed = new WeakSet<MacroSettings>([macroDefaults])
const invalid = () => failure('Некорректные настройки иконок макросов.', 'Invalid macro icon settings.')

function fields(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== keys.length ||
    keys.some(key => {
      const property = Object.getOwnPropertyDescriptor(value, key)
      return !property?.enumerable || !('value' in property)
    })) throw invalid()
  return value as Record<string, unknown>
}

function image(value: unknown) {
  // 4,096 bytes leave one trailing byte: the last sextet has four zero pad bits.
  if (typeof value !== 'string' || value.length !== 4 * Math.ceil(32 * 32 * 4 / 3) ||
      !/^[A-Za-z0-9+/]+[AQgw]==$/.test(value)) throw failure(
    'Для макроса нужны пиксели RGBA 32×32 в формате Base64.',
    'A macro requires Base64 RGBA pixels at 32×32.')
  return value
}

export function parseMacros(input: unknown): MacroSettings {
  if (input && typeof input === 'object' && parsed.has(input as MacroSettings)) return input as MacroSettings
  const { slots } = fields(input, ['slots'])
  if (!Array.isArray(slots) || slots.length > macroSlotCount || Reflect.ownKeys(slots).length !== slots.length + 1)
    throw invalid()
  if (!slots.length) return macroDefaults
  const seen = new Set<number>()
  const entries: MacroSlot[] = []
  for (let i = 0; i < slots.length; i++) {
    const property = Object.getOwnPropertyDescriptor(slots, i)
    if (!property?.enumerable || !('value' in property)) throw invalid()
    const entry: unknown = property.value
    const design = !!entry && typeof entry === 'object' && Object.hasOwn(entry, 'design')
    const row = fields(entry, design ? ['slot', 'image', 'design'] : ['slot', 'image'])
    const { slot } = row
    if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 1 || slot > macroSlotCount || seen.has(slot))
      throw invalid()
    seen.add(slot)
    if (row.image === null && design) throw invalid()
    entries.push(Object.freeze({
      slot, image: row.image === null ? null : image(row.image),
      ...design && { design: parseIconDesign(row.design, image) },
    }))
  }
  entries.sort((a, b) => a.slot - b.slot)
  const settings = Object.freeze({ slots: Object.freeze(entries) })
  parsed.add(settings)
  return settings
}

export function sameMacros(a: MacroSettings, b: MacroSettings) {
  return a === b || (a.slots.length === b.slots.length && a.slots.every((entry, i) => {
    const other = b.slots[i]!
    return entry.slot === other.slot && entry.image === other.image && sameIconDesign(entry.design, other.design)
  }))
}
