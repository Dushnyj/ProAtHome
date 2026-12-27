import type { ClientSkill } from './client.ts'

/** Match only physical rows of a single family. In particular, a normal rank
 * does not include enchanted ranks that refer to it as their base. */
export type RankSelector =
  | { readonly kind: 'ordinary' | 'all' }
  | { readonly kind: 'levels'; readonly levels: readonly number[] }
  | { readonly kind: 'route'; readonly route: number }

const positive = (v: number) => Number.isSafeInteger(v) && v > 0

export function selectRanks(rows: readonly ClientSkill[], select: RankSelector): readonly ClientSkill[] {
  switch (select?.kind) {
    case 'all': return rows
    case 'ordinary': return rows.filter(r => !r.enchanted)
    case 'route': {
      if (!positive(select.route)) throw new Error('Invalid enchant route')
      return rows.filter(r => r.enchanted && Math.floor(r.level / 100) === select.route)
    }
    case 'levels': {
      if (!Array.isArray(select.levels) || !select.levels.length || !select.levels.every(positive))
        throw new Error('Invalid skill rank')
      const levels = new Set(select.levels)
      if (levels.size !== select.levels.length) throw new Error('Duplicate skill rank')
      const selected = rows.filter(r => levels.has(r.level))
      if (selected.length !== levels.size) throw new Error('Missing skill rank in selection')
      return selected
    }
    default: throw new Error('Invalid rank selector')
  }
}
