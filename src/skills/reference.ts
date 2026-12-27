import hf from '../../assets/skills/high-five.json' with { type: 'json' }
import { professionGraph } from './professions.ts'

const methods = ['class','highFiveNewClass','highFiveCrossClass','forgotten','transfer'] as const
const categories = ['ATTACK','OTHER','PASSIVE','TOGGLE','SPECIAL','BUFF','DEBUFF','HEAL'] as const
export type SkillCategory = typeof categories[number]
export type Origin = 'CUSTOM' | 'MODIFIED' | null
export type MatchEvidence = 'high-five' | 'cross-check' | 'description' | 'attributes' | 'series' |
  'unique' | 'unresolved' | 'ambiguous' | 'incompatible' | 'client-book' | 'season-level'
export interface Acquisition {
  readonly key: string
  readonly skillId: number | null
  readonly level: number
  readonly minLevel: number
  readonly method: typeof methods[number] | 'wiki' | 'book' | 'season'
  readonly name: string | null
  readonly origin: Origin
  readonly category: SkillCategory | null
  readonly replaces: string | null
  readonly removedAt: number | null
  /** Item slug from the wiki, NOT a skill ID. */
  readonly book: string | null
  readonly itemId?: number
  readonly evidence: MatchEvidence
  readonly candidates: readonly number[]
}
export function category(value: string) {
  const match = categories.find(c => c === value)
  if (!match) throw new Error('Unrecognized skill category ' + value)
  return match
}
export function validRank(level: unknown, minLevel: unknown) {
  return typeof level === 'number' && Number.isSafeInteger(level) && level > 0 &&
    typeof minLevel === 'number' && Number.isSafeInteger(minLevel) && minLevel >= 1 && minLevel <= 85
}

export function groupBy<T, K>(rows: readonly T[], key: (row: T) => K) {
  const index = new Map<K, T[]>()
  for (const row of rows) {
    const k = key(row)
    const group = index.get(k)
    if (group) group.push(row)
    else index.set(k, [row])
  }
  return index
}

export function highFive() {
  const graph = professionGraph('high-five')
  const rows: Acquisition[] = []
  const seen = new Map<string, number>()
  for (const tree of hf) {
    const { key } = tree
    const method = methods.find(m => m === tree.method)
    if (!method || !graph.get(key)) throw new Error('Unknown reference tree: ' + key)
    for (const tuple of tree.skills) {
      const [skillId, level, minLevel] = tuple
      const identity = [method,key,skillId,level].join(':')
      if (tuple.length !== 3 || !skillId || !Number.isSafeInteger(skillId) || skillId < 1 ||
        !level || !minLevel || !validRank(level, minLevel))
        throw new Error('Invalid reference acquisition: ' + identity)
      // The reference repeats three identical transfer offers for Bishop.
      if (seen.get(identity) === minLevel) continue
      if (seen.has(identity)) throw new Error('Conflicting acquisition: ' + identity)
      seen.set(identity, minLevel)
      rows.push(Object.freeze({ key, skillId, level, minLevel, method, name: null,
        category: null, origin: null, book: null, replaces: null, removedAt: null,
        evidence: 'high-five', candidates: Object.freeze([skillId]) }))
    }
  }
  return Object.freeze(rows)
}
