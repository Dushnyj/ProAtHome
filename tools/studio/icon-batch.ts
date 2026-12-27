import { sameIconDesign, type IconDesign } from '../../src/skill-icons/design.ts'
import { parseSkillIcons, skillIconLimits, type SkillIconSettings } from '../../src/skill-icons/settings.ts'
import type { IconCard, IconCatalogue, IconRank } from './icon-catalogue.ts'
import { cardKey, replacements, scope, side, source, type Artwork, type Field } from './icon-choices.ts'
import { title } from './icon-labels.ts'
import { plainDesign } from './icon-raster.ts'
import { toText } from './icon-source.ts'
import { tr } from './i18n.ts'

export type BatchRange = 'all' | 'normal' | 'enchanted'
export const batchIncludes = (row:IconRank,field:Field,range:BatchRange) =>
  source(row,field) !== null && (range === 'all' || (row.base === 0) === (range === 'normal'))

export interface BatchGroup {
  card:IconCard
  levels:ReadonlySet<number>
  field:Field
  owners:string[]
  shared:boolean
  design:IconDesign
  before:string
}

const label = (card:IconCard) => title(card) + ' · ID ' + card.id
const unavailable = (card:IconCard) => new Error(label(card) + tr(
  ': нет иконки для выбранного канала и уровней.', ': no icon for the selected channel and levels.'))

/** Split within an ID, never across IDs sharing the same texture. One talent
 * export, on the other hand, must be edited exactly once across all aliases. */
export function batchGroups(data:IconCatalogue, settings:SkillIconSettings, cards:readonly IconCard[],
  field:Field, range:BatchRange):BatchGroup[] {
  const saved = replacements(settings)
  const seen = new Set<string>()
  const originals = new Map<number,string>()
  const groups:BatchGroup[] = []
  for (const card of cards) {
    if (seen.has(cardKey(card))) continue
    seen.add(cardKey(card))
    if (card.card !== null) {
      if (field !== 'icon' || range === 'enchanted') throw unavailable(card)
      for (const id of card.related) seen.add('t' + id)
    }
    const levels = new Set(card.ranks.filter(r => batchIncludes(r,field,range)).map(r => r.level))
    if (!levels.size) throw unavailable(card)
    // Consent covers all selected ranks, even when each variant alone has a single owner.
    const {ranks,owners,shared} = scope(card,field,levels)
    // Different texture references can decode to identical pixels (Coin Toss).
    // Keep them distinct, even if an existing replacement spans both routes.
    type Variant = {design:IconDesign; levels:Set<number>; before:string}
    const variants = new Map<number,Map<Artwork|undefined,Variant>>()
    for (const rank of ranks) {
      const edit = saved.get(card,rank,field)
      const key = source(rank,field)!
      const bucket = variants.get(key) ?? new Map<Artwork|undefined,Variant>()
      const known = bucket.get(edit)
      if (known) { known.levels.add(rank.level); continue }
      let before = edit?.image
      if (before === undefined) {
        const bytes = data.art[key]
        if (bytes?.length !== side(card)**2*4) throw new Error(label(card) + tr(
          ': недоступна исходная иконка уровня ', ': missing original artwork at level ') + rank.level)
        before = originals.get(key) ?? toText(bytes)
        originals.set(key,before)
      }
      // Identical composites may conceal different bases under an opaque fill.
      const design = edit?.design ?? plainDesign(before)
      let variant = [...bucket.values()].find(v => v.before === before && sameIconDesign(v.design,design))
      if (!variant) {
        variant = {before,design,levels:new Set<number>()}
        groups.push({card,field,owners,shared,...variant})
      }
      variant.levels.add(rank.level)
      bucket.set(edit,variant)
      variants.set(key,bucket)
    }
  }
  return groups
}

/** Build a single candidate set. Validate the union of affected owners and all
 * storage limits before the caller can record a history entry or enable a mod. */
export function commitBatch(settings:SkillIconSettings,
  changes:readonly {group:BatchGroup; artwork:Artwork}[], approved:boolean):SkillIconSettings {
  if (!changes.length) return settings
  const covered = new Map<string,{levels:Set<number>;owners:Set<string>}>()
  const exports = new Set<number>()
  const skills:SkillIconSettings['skills'][number][] = []
  const talents:SkillIconSettings['talents'][number][] = []
  const channel = (id:number, field:Field) => id + ':' + field
  for (const {group,artwork} of changes) {
    const {card,field,levels} = group
    const {ranks,shared,owners} = scope(card,field,levels)
    if (!levels.size || ranks.length !== levels.size) throw unavailable(card)
    let allowShared = shared || group.shared
    if (card.card !== null) {
      if (field !== 'icon' || exports.has(card.card) || card.related.some(id => exports.has(id)))
        throw unavailable(card)
      exports.add(card.card)
      for (const id of card.related) exports.add(id)
    } else {
      const key = channel(card.id,field)
      const changed = covered.get(key) ?? {levels:new Set<number>(),owners:new Set<string>()}
      for (const n of levels) {
        if (changed.levels.has(n)) throw new Error(label(card) + tr(': повтор уровня ', ': duplicate level ') + n)
        changed.levels.add(n)
      }
      for (const owner of owners) changed.owners.add(owner)
      allowShared ||= changed.owners.size > 1
      covered.set(key,changed)
    }
    if (allowShared && !approved) throw new Error(tr(
      'Подтвердите изменение общей иконки: ', 'Confirm shared icon changes: ') + label(card))
    const {image,design} = artwork
    const art = {image,...design && {design},allowShared}
    if (card.card !== null) talents.push({cardId:card.card,...art})
    else skills.push({id:card.id,field,levels:ranks.map(r => r.level),...art})
  }
  // Subtract selected cells once, not once per replacement. A single rule may
  // span multiple levels outside the current normal/enchant filter.
  const retained = settings.skills.flatMap(rule => {
    const changed = covered.get(channel(rule.id,rule.field))?.levels
    if (!changed) return [rule]
    const levels = rule.levels.filter(n => !changed.has(n))
    return levels.length ? [{...rule,levels}] : []
  })
  if (retained.length + skills.length > skillIconLimits.skills) throw new Error(tr(
    'Превышен лимит замен умений: ', 'Skill replacement limit exceeded: ') + skillIconLimits.skills)
  return parseSkillIcons({
    skills:[...retained,...skills],
    talents:[...settings.talents.filter(t => !exports.has(t.cardId)),...talents],
  })
}
