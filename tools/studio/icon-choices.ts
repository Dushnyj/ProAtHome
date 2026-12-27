import type { SkillIconSettings } from '../../src/skill-icons/settings.ts'
import type { IconDesign } from '../../src/skill-icons/design.ts'
import type { IconCard, IconRank } from './icon-catalogue.ts'

export type Field = 'icon' | 'icon_panel'
export type Artwork = { readonly image:string; readonly design?:IconDesign }
export const cardKey = (c:IconCard) => c.card === null ? 's' + c.id : 't' + c.card
export const source = (row:IconRank, field:Field) => field === 'icon' ? row.icon : row.panel
export const installed = (row:IconRank, field:Field) =>
  field === 'icon' ? row.installedIcon ?? row.icon : row.installedPanel ?? row.panel
export const side = (card:IconCard) => card.card === null ? 32 : 64

export function replacements(set:SkillIconSettings) {
  const skills = new Map<number,Map<Field,Map<number,Artwork>>>()
  for (const edit of set.skills) {
    const fields = skills.get(edit.id) ?? new Map<Field,Map<number,Artwork>>()
    const levels = fields.get(edit.field) ?? new Map<number,Artwork>()
    for (const n of edit.levels) levels.set(n,edit)
    fields.set(edit.field,levels)
    skills.set(edit.id,fields)
  }
  const talents = new Map(set.talents.map(t => [t.cardId,t]))
  const talent = (c:IconCard) => talents.get(c.card!) ?? c.related.map(k => talents.get(k)).find(Boolean)
  const get = (c:IconCard,r:IconRank,field:Field) => c.card === null
    ? skills.get(c.id)?.get(field)?.get(r.level) : talent(c)
  return {
    get,
    has: (c:IconCard) => c.card === null ? skills.has(c.id) : !!talent(c),
    first: (c:IconCard) => c.card === null
      ? (skills.get(c.id)?.get('icon')?.values().next().value ?? skills.get(c.id)?.get('icon_panel')?.values().next().value)?.image
      : talent(c)?.image,
  }
}

export function scope(card:IconCard, field:Field, levels:ReadonlySet<number>) {
  const ranks = card.ranks.filter(r => levels.has(r.level) && source(r,field) !== null)
  const owners = [...new Set(ranks.flatMap(r => r.owners))]
  return { ranks,owners,shared:owners.length > 1 || (card.card !== null && card.related.length > 1) }
}

/** Split existing edits by the exact selection. Empty image removes overrides
 * without deleting different art, other levels, or the second channel. */
export function replaceChoice(set:SkillIconSettings, card:IconCard, field:Field, levels:ReadonlySet<number>,
  artwork:Artwork | null, approved:boolean): SkillIconSettings {
  const impact = scope(card,field,levels)
  if (!impact.ranks.length || impact.ranks.length !== levels.size) throw new Error('Empty or stale icon selection')
  if (artwork && impact.shared && !approved) throw new Error('Shared artwork requires confirmation')
  if (card.card !== null) {
    const talents = set.talents.filter(t => t.cardId !== card.card && !card.related.includes(t.cardId))
    if (artwork) talents.push({cardId:card.card,...artwork,allowShared:impact.shared})
    return {skills:set.skills,talents}
  }
  const skills = set.skills.flatMap(rule => {
    if (rule.id !== card.id || rule.field !== field) return [rule]
    const remaining = rule.levels.filter(n => !levels.has(n))
    return remaining.length ? [{...rule,levels:remaining}] : []
  })
  if (artwork) skills.push({id:card.id,field,levels:impact.ranks.map(r => r.level),...artwork,allowShared:impact.shared})
  return {skills,talents:set.talents}
}
