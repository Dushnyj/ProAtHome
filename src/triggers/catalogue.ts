import { parseReference } from '../texture-links.ts'
import { label } from '../skills/anchors.ts'
import type { ClientSkill, SkillDatabase, SkillRole } from '../skills/index.ts'
import { skillDirectory, type SkillDirectory } from '../skills/directory.ts'
import { reviewStatus, type StatusReview } from '../skills/status-review.ts'

export type TriggerCategory = 'buff' | 'mixed' | 'custom' | 'song' | 'toggle' | 'native' | 'blocked'
export type TriggerReason = 'unconfirmed' | 'incompatible-rank' | 'item' | 'debuff' | 'passive' |
  'inconsistent' | 'unknown-type' | 'action' | 'not-buff' | 'native' | 'mixed' | 'song' | 'toggle' | 'custom'

export interface TriggerEntry {
  readonly id: number
  readonly levels: readonly ClientSkill[]
  readonly category: TriggerCategory
  readonly reasons: readonly TriggerReason[]
  readonly review?: StatusReview
  readonly nameRu: string
  readonly nameEn: string
  readonly icon: string
  readonly roles: readonly SkillRole[]
  /** All potentially affected professions, not just the current filter. */
  readonly classes: readonly string[]
  readonly sourceClasses: readonly string[]
  readonly learningClasses: readonly string[]
  readonly talentCards: readonly number[]
  readonly seasonalClasses: readonly string[]
  /** Inferred relations, not additional targets for an edit. */
  readonly triggeredBy: readonly number[]
  readonly produces: readonly number[]
  readonly customDebuff: boolean
}

// Active status IDs, not tooltip IDs, from the Scryde Debuffs options.
// Whether an option is enabled is not recorded in skillgrp.dat.
const customDebuffs = new Set([
  1323,1410,176,139,420,406,784,5562,785,788,5564,789,786,5563,787,7667,761,5561,5576,
  1476,1479,1478,1470,1444,1487,
])

/** Use the unmodified client as a baseline. No server behaviour, duration or
 * visible row can be inferred solely from is_magic, even when it equals 4. */
export function triggerCatalogue(db:SkillDatabase, rows:readonly ClientSkill[]): TriggerEntry[] {
  return triggerEntries(skillDirectory(db,rows))
}

export function triggerEntries({lib, owners, triggerIds, sourceClasses}:SkillDirectory):TriggerEntry[] {
  const result:TriggerEntry[] = []
  for (const id of triggerIds) {
    const family = lib.family(id)
    if (!family) continue
    const levels = family.levels
    const first = family.ordinary[0] ?? levels[0]!
    const reasons = new Set<TriggerReason>()
    const classes = new Set<string>(), learning = new Set<string>(), seasonal = new Set<string>()
    const cards = new Set<number>()
    const roles = new Set<SkillRole>()
    const customDebuff = customDebuffs.has(id)
    const native = first.isMagic === 4
    let hasOwner = false
    for (const rank of levels) {
      const match = lib.inspect(id,rank.level)!
      for (const cls of owners(match)) classes.add(cls)
      for (const key of match.owners) learning.add(key)
      for (const slot of match.talents) cards.add(slot.cardId)
      for (const claim of match.season) seasonal.add(claim.key)
      for (const role of match.categories) roles.add(role)
      if (match.learning.length || match.talents.length || match.season.some(s=>s.binding==='candidate')) hasOwner = true
      if (!match.base || match.issue || (!rank.nameEn.trim() && !rank.nameRu.trim()) || !parseReference(rank.icon) ||
          !Number.isSafeInteger(rank.level) || rank.level < 1 ||
          rank.enchanted && (label(match.base.nameEn) !== label(rank.nameEn) || label(match.base.nameRu) !== label(rank.nameRu)))
        reasons.add('incompatible-rank')
      if (match.possibleItemEffect) reasons.add('item')
      if (rank.isDebuff !== false) reasons.add('debuff')
      if (match.mode === 'passive') reasons.add('passive')
      if (rank.operateType !== first.operateType || rank.isMagic !== first.isMagic) reasons.add('inconsistent')
      if (rank.operateType === 0) reasons.add('action')
      if (![0,1,3,4].includes(rank.isMagic) || ![0,1,2,3].includes(rank.operateType)) reasons.add('unknown-type')
      if (!native && !match.categories.includes('BUFF')) reasons.add('not-buff')
    }

    // Only a whole, homogeneous family can be considered. A reviewed role
    // must match every base identity, including those behind enchant routes.
    if (!native && !hasOwner) reasons.add('unconfirmed')
    const review = reviewStatus(family,roles)
    if (review?.decision === 'mismatch' && roles.size <= 1) reasons.add('incompatible-rank')
    const mixed = roles.size > 1 && review?.decision !== 'carrier'
    const blocked = reasons.size > 0
    if (customDebuff) reasons.add('custom')
    if (native) reasons.add('native')
    if (first.isMagic === 3) reasons.add('song')
    if (first.operateType === 3) reasons.add('toggle')
    if (mixed) reasons.add('mixed')
    const category = blocked ? 'blocked' : native ? 'native' : customDebuff ? 'custom' :
      first.isMagic === 3 ? 'song' : first.operateType === 3 ? 'toggle' : mixed ? 'mixed' : 'buff'
    result.push({
      ...review && {review},
      id, levels, category, reasons:[...reasons], nameRu:first.nameRu, nameEn:first.nameEn, icon:first.icon,
      roles:[...roles], classes:[...classes], sourceClasses:sourceClasses(id), learningClasses:[...learning], seasonalClasses:[...seasonal],
      talentCards:[...cards], customDebuff, triggeredBy:[...new Set(family.triggeredBy.map(link=>link.from))],
      produces:[...new Set(family.produces.map(link=>link.to))],
    })
  }
  return result.sort((a,b)=>a.id-b.id)
}
