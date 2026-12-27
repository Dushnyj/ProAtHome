import type { Pixels } from 'utx-engine'
import type { SkillIconSet } from '../skill-set/build.ts'
import { parseIconDesign, sameIconDesign, type IconDesign } from './design.ts'
import { failure } from '../messages.ts'
import catalog from '../../assets/skills/talents.json' with { type: 'json' }

export interface SkillIconSettings {
  readonly skills: readonly {
    readonly id: number
    readonly field: 'icon' | 'icon_panel'
    readonly levels: readonly number[]
    readonly image: string
    readonly design?: IconDesign
    readonly allowShared: boolean
  }[]
  readonly talents: readonly {
    readonly cardId: number
    readonly image: string
    readonly design?: IconDesign
    readonly allowShared: boolean
  }[]
}

export const skillIconDefaults: SkillIconSettings = Object.freeze({
  skills: Object.freeze([]), talents: Object.freeze([]),
})

// Rendered pixels and optional recipes share 7 MiB. Keep the remaining MiB
// of the portable file for keys, explicit rank lists and other mods.
export const skillIconLimits = Object.freeze({
  skills: 1024, talents: catalog.cards.length, cells: 73_049, imageChars: 7 * 1024 * 1024,
})
const encodedSize = (size: 32 | 64) => 4 * Math.ceil(size * size * 4 / 3)
const parsed = new WeakSet<SkillIconSettings>([skillIconDefaults])
const invalid = () => failure('Некорректные настройки иконок умений.', 'Invalid skill icon settings.')

function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    Reflect.ownKeys(value).length !== keys.length ||
    keys.some(key => {
      const field = Object.getOwnPropertyDescriptor(value, key)
      return !field?.enumerable || !('value' in field)
    })) throw invalid()
  return value as Record<string, unknown>
}

function list(value: unknown, max: number): readonly unknown[] {
  if (!Array.isArray(value) || value.length > max || Reflect.ownKeys(value).length !== value.length + 1) throw invalid()
  for (let i = 0; i < value.length; i++) {
    const property = Object.getOwnPropertyDescriptor(value, i)
    if (!property?.enumerable || !('value' in property)) throw invalid()
  }
  return value
}

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 0x7fffffff

// Both pixel sizes leave one final byte, so only four canonical last sextets exist.
// Reject a URL, missing/extra padding, aliases and whitespace before allocating pixels.
function image(value: unknown, size: 32 | 64): string {
  if (typeof value !== 'string' || value.length !== encodedSize(size) ||
    !/^[A-Za-z0-9+/]+[AQgw]==$/.test(value)) throw failure(
      'Нужны пиксели RGBA ' + size + '×' + size + ' в формате Base64.',
      'Expected Base64 RGBA pixels at ' + size + '×' + size + '.')
  return value
}

/** Persist exact physical ranks, not open-ended routes or "all" selectors that
 * can silently acquire additional targets after a client update. */
export function parseSkillIcons(value: unknown): SkillIconSettings {
  if (value && typeof value === 'object' && parsed.has(value as SkillIconSettings))
    return value as SkillIconSettings
  const raw = record(value, ['skills', 'talents'])
  const entries = list(raw.skills, skillIconLimits.skills)
  const cards = list(raw.talents, skillIconLimits.talents)
  if (!entries.length && !cards.length) return skillIconDefaults
  let remaining = skillIconLimits.imageChars - entries.length * encodedSize(32) - cards.length * encodedSize(64)
  const tooLarge = () => failure('Иконки набора занимают больше 7 МиБ.', 'Set icons exceed 7 MiB.')
  if (remaining < 0) throw tooLarge()
  const utf8 = new TextEncoder()
  function artwork(entry: unknown, keys: string[], size: 32 | 64) {
    const hasDesign = !!entry && typeof entry === 'object' && Object.hasOwn(entry, 'design')
    const row = record(entry, hasDesign ? [...keys, 'design'] : keys)
    const encoded = image(row.image, size)
    if (!hasDesign) return { row, art: { image: encoded } }
    const design = parseIconDesign(row.design, base => image(base, size))
    // Replace two JSON braces with the one comma preceding the new field.
    remaining -= utf8.encode(JSON.stringify({ design })).length - 1
    if (remaining < 0) throw tooLarge()
    return { row, art: { image: encoded, design } }
  }

  const cells = new Set<string>()
  const skills = Array.from(entries, entry => {
    const { row: { id, field, levels, allowShared }, art } = artwork(entry, ['id', 'field', 'levels', 'image', 'allowShared'], 32)
    if (!positive(id) || (field !== 'icon' && field !== 'icon_panel') || typeof allowShared !== 'boolean') throw invalid()
    const ranks = list(levels, skillIconLimits.cells - cells.size)
    if (!ranks.length) throw invalid()
    const selected = Array.from(ranks, level => {
      if (!positive(level)) throw invalid()
      const key = id + ':' + field + ':' + level
      if (cells.has(key)) throw failure('Повторная замена иконки: ' + key, 'Duplicate icon replacement: ' + key)
      cells.add(key)
      return level
    })
    return Object.freeze({ id, field, levels: Object.freeze(selected), ...art, allowShared })
  })
  const seen = new Set<number>()
  const textures = new Map<string,string>()
  const talents = Array.from(cards, entry => {
    const { row: { cardId, allowShared }, art } = artwork(entry, ['cardId', 'image', 'allowShared'], 64)
    // A card number is zero-based, unlike skill IDs. Two cards can refer to
    // one physical export. Leave ownership approval to the selected profile.
    if (typeof cardId !== 'number' || !Number.isInteger(cardId) || cardId < 0 ||
      cardId >= catalog.cards.length || seen.has(cardId) || typeof allowShared !== 'boolean') throw invalid()
    seen.add(cardId)
    const texture = catalog.cards[cardId]!.icon.toLowerCase()
    if (textures.has(texture) && textures.get(texture) !== art.image) throw failure(
      'Для общей иконки талантов выбраны разные изображения.', 'One shared talent icon has conflicting images.')
    textures.set(texture, art.image)
    return Object.freeze({ cardId, ...art, allowShared })
  })
  const settings = Object.freeze({ skills: Object.freeze(skills), talents: Object.freeze(talents) })
  parsed.add(settings)
  return settings
}

export function sameSkillIcons(a: SkillIconSettings, b: SkillIconSettings) {
  return a === b || (a.skills.length === b.skills.length && a.talents.length === b.talents.length &&
    a.skills.every((v, i) => {
      const other = b.skills[i]!
      return v.id === other.id && v.field === other.field && v.allowShared === other.allowShared &&
        v.image === other.image && sameIconDesign(v.design, other.design) && v.levels.length === other.levels.length &&
        v.levels.every((rank, j) => rank === other.levels[j])
    }) && a.talents.every((v, i) => {
      const other = b.talents[i]!
      return v.cardId === other.cardId && v.allowShared === other.allowShared && v.image === other.image &&
        sameIconDesign(v.design, other.design)
    }))
}

function pixels(image: string, size: 32 | 64): Pixels {
  const data = atob(image)
  const rgba = new Uint8Array(data.length)
  for (let i = 0; i < data.length; i++) rgba[i] = data.charCodeAt(i)
  return { width: size, height: size, rgba }
}

export function decodeSkillIcons(settings: SkillIconSettings): SkillIconSet {
  const { skills, talents } = parseSkillIcons(settings)
  return {
    skills: skills.map(({ id, field, levels, image, allowShared }) => ({
      id, field, select: { kind: 'levels', levels }, image: pixels(image, 32), allowShared,
    })),
    talents: talents.map(({ cardId, image, allowShared }) => ({ cardId, image: pixels(image, 64), allowShared })),
  }
}
