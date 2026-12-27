import type { ClientSkill, SkillDatabase } from '../skills/index.ts'
import { selectRanks, type RankSelector } from '../skills/ranks.ts'
import type { DatTriggerChange } from '../skills/skillgrp.ts'
import { triggerCatalogue, type TriggerEntry } from './catalogue.ts'

export interface TriggerTarget {
  readonly id: number
  /** Omission selects this ID's entire family, including enchanted ranks. */
  readonly select?: RankSelector
  readonly allowShared?: boolean
}

export interface TriggerImpact extends Pick<TriggerEntry,
  'id' | 'classes' | 'talentCards' | 'seasonalClasses' | 'triggeredBy' | 'produces'> {
  readonly ordinary: readonly number[]
  readonly enchanted: readonly { level:number; base:number; route:number }[]
  readonly changes: readonly DatTriggerChange[]
}

/** The catalogue is derived from the same baseline as the icons. A request
 * cannot supply its own eligibility, class filter, field or replacement type. */
export function planTriggers(db: SkillDatabase, rows: readonly ClientSkill[],
  targets: readonly TriggerTarget[]): readonly TriggerImpact[] {
  if (!targets.length) return []
  const entries = new Map(triggerCatalogue(db,rows).map(e => [e.id,e]))
  const occupied = new Set<string>()
  return targets.map(({ id,select = {kind:'all'},allowShared }) => {
    const entry = entries.get(id)
    if (!entry) throw new Error('Unknown trigger ID: ' + id)
    if (entry.category !== 'buff')
      throw new Error('Ineligible trigger ' + id + ': ' + entry.category + ' (' + entry.reasons.join(', ') + ')')
    if (entry.classes.length > 1 && allowShared !== true)
      throw new Error('Shared skill requires explicit approval: ' + id)
    const selected = selectRanks(entry.levels,select)
    if (!selected.length) throw new Error('Empty trigger selection: ' + id)
    const changes = selected.map(({ level,isMagic }): DatTriggerChange => {
      const key = id + ':' + level
      if (occupied.has(key)) throw new Error('Overlapping trigger selections: ' + key)
      occupied.add(key)
      if (isMagic !== 0 && isMagic !== 1) throw new Error('Unsupported trigger type: ' + key)
      return { id,level,field:'is_magic',before:isMagic,after:4 }
    })
    const { classes,talentCards,seasonalClasses,triggeredBy,produces } = entry
    return { id,classes,talentCards,seasonalClasses,triggeredBy,produces,changes,
      ordinary:selected.filter(r => !r.enchanted).map(r => r.level),
      enchanted:selected.filter(r => r.enchanted).map(r => ({
        level:r.level,base:r.enchantSkillLevel,route:Math.floor(r.level / 100),
      })) }
  })
}
