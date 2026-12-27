import type { TriggerChoice, TriggerSettings } from '../../src/triggers/settings.ts'
import type { TriggerCard, TriggerRank } from './icon-catalogue.ts'
import { inBranch } from './icon-branches.ts'
import { normalized } from './icon-labels.ts'

export type TriggerTab = 'buff' | 'native' | 'selected'
export type TriggerFilter = {
  tab:TriggerTab
  jobs:string[]
  query:string
  kind:string
  flags:Set<string>
}

export const initialFilter = (tab:TriggerTab = 'buff'):TriggerFilter =>
  ({tab,jobs:[],query:'',kind:'',flags:new Set()})

const conditions:Record<string,(card:TriggerCard,selected:boolean) => boolean> = {
  selected:(_,on) => on,
  unselected:(_,on) => !on,
  shared:c => c.classes.length > 1,
  unique:c => c.classes.length === 1,
  enchanted:c => c.ranks.some(r => r.base !== 0),
  ordinary:c => c.ranks.every(r => !r.base),
  seasonal:c => c.seasonalClasses.length > 0,
}

export function filterTriggers(cards:readonly TriggerCard[], filter:TriggerFilter, selected:ReadonlySet<number>) {
  const {tab,jobs,kind,flags} = filter
  const query = normalized(filter.query).replace(/^#/,'')
  const rows = cards.filter(c => {
    const on = selected.has(c.id)
    if (tab === 'selected' ? !on : c.category !== tab) return false
    if (jobs.length && !jobs.some(k=>inBranch(k,c.classes))) return false
    if (kind === 'talent' ? !c.talentCards.length : kind && !c.casts.some(v=>v===kind)) return false
    for (const key of flags) if (!conditions[key]?.(c,on)) return false
    if (!query || normalized(c.nameRu + ' ' + c.nameEn).includes(query) || String(c.id).includes(query)) return true
    // Never direct a search for a different ID to a writable card.
    return tab==='native' && c.triggeredBy.some(id=>String(id)===query || normalized(c.linkNames?.[id] ?? '').includes(query))
  })
  if (/^\d+$/.test(query)) rows.sort((a,b)=>Number(String(b.id)===query)-Number(String(a.id)===query))
  return rows
}

export const route = (rank:TriggerRank) => rank.base ? Math.floor(rank.level / 100) : 0
export const rankSet = (card:TriggerCard, choice?:TriggerChoice) =>
  new Set(choice?.levels ?? card.ranks.map(r=>r.level))

/** Batch adds only absent families. Keep the saved scope of already-selected
 * families even if the new list was obtained from another class or filter. */
export function addTriggers(existing:TriggerSettings, cards:readonly TriggerCard[], approved:boolean):TriggerSettings {
  const ids = new Set(existing.map(v=>v.id))
  const result = [...existing]
  for (const card of cards) {
    if (card.category !== 'buff' || ids.has(card.id)) continue
    const shared = card.classes.length > 1
    if (shared && !approved) continue
    ids.add(card.id)
    result.push({id:card.id,levels:card.ranks.map(r=>r.level),...shared && {allowShared:true}})
  }
  return result
}

export function rangeFor(card:TriggerCard, scope:string) {
  return card.ranks.filter(r=>scope === 'all' || scope === 'ordinary' && !r.base ||
    scope === 'enchanted' && r.base || scope === 'route:' + route(r)).map(r=>r.level)
}

export function selectionRange(ids:readonly number[], from:number | undefined, to:number) {
  const a = from === undefined ? -1 : ids.indexOf(from), b = ids.indexOf(to)
  return a < 0 || b < 0 ? [to] : ids.slice(Math.min(a,b),Math.max(a,b)+1)
}
