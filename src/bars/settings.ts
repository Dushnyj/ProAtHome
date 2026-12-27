import { failure } from '../messages.ts'

export const groups = ['main', 'party', 'compact', 'pet'] as const
export type Group = typeof groups[number]
export const stats = {
  main: ['hp', 'mp', 'cp', 'exp'],
  party: ['hp', 'mp', 'cp'],
  compact: ['hp', 'mp', 'cp'],
  pet: ['hp', 'mp'],
} as const
export type Stat = typeof stats.main[number]
export type Bar = {
  color: string | null
  brightness: number
  opacity: number
  flat: boolean
}
export type BarsSettings = {
  vitality: Bar
  linked: Record<Exclude<Group, 'main'>, boolean>
} & { [G in Group]: Record<typeof stats[G][number], Bar> }

export const barDefaults: Bar = Object.freeze({ color: null, brightness: 100, opacity: 100, flat: false })
export const barsDefaults: BarsSettings = Object.freeze({
  vitality: barDefaults,
  linked: Object.freeze({ party: true, compact: true, pet: true }),
  main: Object.freeze({ hp: barDefaults, mp: barDefaults, cp: barDefaults, exp: barDefaults }),
  party: Object.freeze({ hp: barDefaults, mp: barDefaults, cp: barDefaults }),
  compact: Object.freeze({ hp: barDefaults, mp: barDefaults, cp: barDefaults }),
  pet: Object.freeze({ hp: barDefaults, mp: barDefaults }),
})

const invalid = () => failure('Неверные настройки полосок.', 'Invalid gauge settings.')
function fields(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype ||
      Reflect.ownKeys(value).length !== keys.length || keys.some(k => {
        const d = Object.getOwnPropertyDescriptor(value, k)
        return !d?.enumerable || !('value' in d)
      })) throw invalid()
  return value as Record<string, unknown>
}

const keys = Object.keys(barDefaults)
function bar(value: unknown): Bar {
  const { color, brightness, opacity, flat } = fields(value, keys)
  if ((color !== null && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) ||
      typeof brightness !== 'number' || !Number.isInteger(brightness) || brightness < 50 || brightness > 150 ||
      typeof opacity !== 'number' || !Number.isInteger(opacity) || opacity < 0 || opacity > 100 ||
      typeof flat !== 'boolean') throw invalid()
  return Object.freeze({ color: color === null ? null : color.toUpperCase(), brightness, opacity, flat })
}

export { bar as parseBar }

const barKeys = Object.keys(barsDefaults)
const v6Keys = barKeys.filter(key => key !== 'vitality')

export function parseBars(value: unknown, schema: 6 | 7 = 7): BarsSettings {
  const s = fields(value, schema === 6 ? v6Keys : barKeys)
  const { party, compact, pet } = fields(s.linked, Object.keys(barsDefaults.linked))
  if (typeof party !== 'boolean' || typeof compact !== 'boolean' || typeof pet !== 'boolean') throw invalid()
  const main = fields(s.main, stats.main)
  const member = fields(s.party, stats.party)
  const small = fields(s.compact, stats.compact)
  const summon = fields(s.pet, stats.pet)
  return Object.freeze({
    vitality: schema === 6 ? barDefaults : bar(s.vitality),
    linked: Object.freeze({ party, compact, pet }),
    main: Object.freeze({ hp: bar(main.hp), mp: bar(main.mp), cp: bar(main.cp), exp: bar(main.exp) }),
    party: Object.freeze({ hp: bar(member.hp), mp: bar(member.mp), cp: bar(member.cp) }),
    compact: Object.freeze({ hp: bar(small.hp), mp: bar(small.mp), cp: bar(small.cp) }),
    pet: Object.freeze({ hp: bar(summon.hp), mp: bar(summon.mp) }),
  })
}

// Linked groups retain their own values for the next time they are detached.
export function effectiveBar(s: BarsSettings, group: Group, stat: Stat): Bar {
  const local: Partial<Record<Stat, Bar>> = s[group]
  const current = local[stat]
  if (!current) throw invalid()
  return group !== 'main' && s.linked[group] ? s.main[stat] : current
}

export function standardBar(b: Bar) {
  return b.color === null && b.brightness === 100 && b.opacity === 100 && !b.flat
}

// Only L2UI_CT1 fills. Vitality is independently applied to patch.utx.
export function standardBars(s: BarsSettings) {
  return groups.every(group => stats[group].every(stat => standardBar(effectiveBar(s, group, stat))))
}
