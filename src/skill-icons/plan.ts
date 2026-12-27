import { fold } from '../texture-links.ts'
import { bindSkills, type ClientSkill, type SkillDatabase } from '../skills/index.ts'
import { selectRanks, type RankSelector } from '../skills/ranks.ts'
import { ownership } from '../skills/ownership.ts'
export { ownership } from '../skills/ownership.ts'

export type IconSelector = RankSelector | { readonly kind: 'art'; readonly path: string }

export interface IconTarget {
  readonly id: number
  readonly select: IconSelector
  readonly field?: 'icon' | 'icon_panel'
  readonly allowShared?: boolean
}

export interface IconRowImpact {
  readonly id: number
  readonly level: number
  readonly field: 'icon' | 'icon_panel'
  readonly before: string
  readonly owners: readonly string[]
  readonly possibleOwners: readonly string[]
  readonly talentCards: readonly number[]
  readonly seasonalClasses: readonly string[]
  readonly shared: boolean
}

export interface IconImpact {
  readonly rows: readonly IconRowImpact[]
  readonly shared: boolean
  readonly approved: boolean
}

const positive = (v: number) => Number.isSafeInteger(v) && v > 0
const present = (value: string) => !!value.trim() && fold(value.trim()) !== 'none'

function selectRows(rows: readonly ClientSkill[], target: IconTarget) {
  const { select, field = 'icon' } = target
  if (field !== 'icon' && field !== 'icon_panel') throw new Error('Invalid icon field')
  const value = (s: ClientSkill) => field === 'icon' ? s.icon : s.iconPanel
  const usable = rows.filter(r => present(value(r)))
  return select.kind === 'art' ? usable.filter(r => fold(value(r)) === fold(select.path)) : selectRanks(usable,select)
}

/** Resolve physical DAT cells before encoding any art. Matching a name, class, shared
 * texture or related effect never adds a second ID to the write set. */
export function planSkillIcons(db: SkillDatabase, rows: readonly ClientSkill[],
  targets: readonly IconTarget[]): readonly IconImpact[] {
  if (!targets.length) return []
  const lib = bindSkills(db, rows)
  const occupied = new Set<string>()
  const owners = ownership(db)
  const plans = targets.map((target): IconImpact => {
    const { id, field = 'icon' } = target
    const family = positive(id) && lib.family(id)
    if (!family) throw new Error('Unknown skill ID: ' + id)
    const selection = selectRows(family.levels, target)
    if (!selection.length) throw new Error('No matching icon for ' + id + ' / ' + field)
    const selected = selection.map((skill): IconRowImpact => {
      const { level } = skill
      const cell = [id,level,field].join(':')
      if (occupied.has(cell)) throw new Error('Overlapping icon selections: ' + cell)
      occupied.add(cell)
      const info = lib.inspect(id, level)!
      if (!info.base) throw new Error('Missing base rank for ' + cell)
      if (info.issue || (!skill.nameEn && !skill.nameRu)) throw new Error('Unverified skill identity: ' + cell)
      const potential = owners(info)
      const seasonal = new Set(info.season.map(s => s.key))
      return Object.freeze({ id, level, field, before: field === 'icon' ? skill.icon : skill.iconPanel,
        owners: Object.freeze(info.owners), possibleOwners: Object.freeze([...potential]),
        talentCards: Object.freeze([...new Set(info.talents.map(s => s.cardId))]),
        seasonalClasses: Object.freeze([...seasonal]), shared: potential.size > 1 })
    })
    const shared = new Set(selected.flatMap(s => s.possibleOwners)).size > 1
    return Object.freeze({ rows: Object.freeze(selected), shared,
      approved: target.allowShared === true })
  })
  return Object.freeze(plans)
}

export function requireApproval(plans: readonly IconImpact[]) {
  for (const plan of plans) if (plan.shared && !plan.approved)
    throw new Error('Shared skill requires explicit approval: ' + plan.rows[0]!.id)
}
