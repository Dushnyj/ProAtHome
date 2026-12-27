import { failure } from '../messages.ts'
import type { TriggerTarget } from './plan.ts'

export interface TriggerChoice {
  readonly id: number
  /** Physical DAT ranks, including the route prefix. Omission explicitly means all. */
  readonly levels?: readonly number[]
  readonly allowShared?: boolean
}
export type TriggerSettings = readonly TriggerChoice[]
export const triggerDefaults: TriggerSettings = Object.freeze([])

// Bound work at import independently of catalogue eligibility. The planner
// must recheck the selected IDs, ranks and ownership against the actual DAT.
const maxFamilies = 9_917, maxRanks = 73_049
const trusted = new WeakSet<TriggerSettings>([triggerDefaults])
const invalid = () => failure('Некорректные настройки триггеров.', 'Invalid trigger settings.')

function data(value: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key)
  if (!descriptor?.enumerable || !('value' in descriptor)) throw invalid()
  return descriptor.value
}

function list(value: unknown, limit: number): readonly unknown[] {
  if (!Array.isArray(value) || value.length > limit || Reflect.ownKeys(value).length !== value.length + 1)
    throw invalid()
  return Array.from({length:value.length}, (_,i) => data(value, String(i)))
}

function positive(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 0x7fffffff) throw invalid()
  return value
}

export function parseTriggers(value: unknown): TriggerSettings {
  if (value && typeof value === 'object' && trusted.has(value as TriggerSettings)) return value as TriggerSettings
  const rows = list(value,maxFamilies)
  if (!rows.length) return triggerDefaults
  const ids = new Set<number>()
  let remaining = maxRanks
  const settings = rows.map((row): TriggerChoice => {
    if (!row || typeof row !== 'object' || Array.isArray(row) ||
        Reflect.ownKeys(row).some(k => k !== 'id' && k !== 'levels' && k !== 'allowShared')) throw invalid()
    const id = positive(data(row,'id'))
    if (ids.has(id)) throw invalid()
    ids.add(id)
    const shared = Object.hasOwn(row,'allowShared') ? data(row,'allowShared') : false
    if (typeof shared !== 'boolean') throw invalid()
    const choice = shared ? {id,allowShared:true} : {id}
    if (!Object.hasOwn(row,'levels')) return Object.freeze(choice)
    const levels = list(data(row,'levels'), remaining).map(positive).sort((a,b) => a - b)
    if (!levels.length || levels.some((level,i) => level === levels[i-1])) throw invalid()
    remaining -= levels.length
    return Object.freeze({...choice, levels:Object.freeze(levels)})
  })
  const result = Object.freeze(settings.sort((a,b) => a.id - b.id))
  trusted.add(result)
  return result
}

export function sameTriggers(a: TriggerSettings, b: TriggerSettings) {
  return a === b || (a.length === b.length && a.every(({ id, levels, allowShared }, i) => {
    const other = b[i]!
    if (id !== other.id || allowShared !== other.allowShared) return false
    const ranks = other.levels
    if (!levels || !ranks) return levels === ranks
    return levels.length === ranks.length && levels.every((level,j) => level === ranks[j])
  }))
}

export function decodeTriggers(settings: TriggerSettings): readonly TriggerTarget[] {
  return parseTriggers(settings).map(({ id,levels,allowShared }) => ({
    id, ...(levels && {select:{kind:'levels' as const,levels}}), ...(allowShared && {allowShared}),
  }))
}
