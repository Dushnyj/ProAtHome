import type { TriggerChoice } from '../../src/triggers/settings.ts'
import type { Snapshot } from '../../src/sets/index.ts'
import type { IconCard, TriggerCard, TriggerRank } from './icon-catalogue.ts'

// A sample party, not an inference about what the player has active. IDs are
// deliberate: a name, shared artwork or relationship never selects another ID.
const ordinary = [1086,1204,1040,1068,1036,1077,1242,1035,1045,1048,1085,1240,1268,1044]
const procs = [5426,5573,5557]
const songs = [264,267,268,271,273]
const negative = [1160]
export const demoFrames = 6
/** In the trigger editor, an uncommitted draft is intentionally previewable.
 * The theme editor only composes enabled mods, never their inactive drafts. */
export function themeEffects(item: Pick<Snapshot,'triggers'|'triggersEnabled'|'skillIconsEnabled'|'skillIcons'>) {
  const choices = item.triggersEnabled ? item.triggers : []
  const icons = item.skillIconsEnabled ? item.skillIcons.skills.filter(rule=>rule.field==='icon') : []
  return { choices, icons, needed:choices.length>0 || icons.length>0 }
}
export interface HudSkill {
  id: number
  card: IconCard
  rank: TriggerRank
}
type HudExample = {
  focus?:number | undefined
  level?:number | undefined
  frame?:number
  columns?:number
  context?:readonly IconCard[]
  edited?:(card:TriggerCard,rank:TriggerRank)=>boolean
}

/** Both halves use one bounded cast list. An enchantment is an address,
 * not a second active effect or permission to include its entire route. */
export function hudEffects(cards:readonly TriggerCard[], choices:readonly TriggerChoice[],
  {focus,level,frame=0,columns=12,context=[],edited}:HudExample) {
  const family = new Map(cards.map(c=>[c.id,c]))
  const selected = new Map(choices.map(c=>[c.id,c]))
  const count = Math.max(5,Math.min(12,columns))
  const active = new Map<number,HudSkill>()
  const native:HudSkill[] = [], extras:HudSkill[] = [], buffs:HudSkill[] = []
  function add(id:number, list:HudSkill[], preferred?:number) {
    const card = family.get(id)
    if (!card || active.has(id)) return
    const levels = selected.get(id)?.levels
    // Explicit inspection wins. Otherwise preview a modified image if one
    // exists within this scope; never widen the scope to showcase artwork.
    const ranks = levels ? card.ranks.filter(r=>levels.includes(r.level)) : card.ranks
    const rank = card.ranks.find(r=>r.level===preferred) ??
      (edited && ranks.find(r=>edited(card,r))) ?? ranks.find(r=>!r.base) ?? ranks[0] ?? card.ranks[0]
    if (!rank) return
    const effect = {id,card,rank}
    active.set(id,effect)
    list.push(effect)
  }
  if (focus !== undefined) {
    add(focus,extras,level)
    // Include a related proc as a separate sample; never move it implicitly.
    for (const id of family.get(focus)?.produces ?? []) if (family.get(id)?.category==='native') add(id,native)
  }
  for (const id of procs) if (native.length < 2) add(id,native)
  for (const {id} of choices) if (extras.length+native.length < count) add(id,extras)
  for (const id of ordinary) if (buffs.length+extras.length < count+2) add(id,buffs)

  const fillers = new Map(context.filter(c=>c.card===null).map(c=>[c.id,c]))
  function strip(ids:number[]) {
    const slots:HudSkill[] = []
    for (const id of ids) {
      const card = fillers.get(id), rank = card?.ranks[0]
      if (card && rank && !active.has(id)) slots.push({id,card,rank:{...rank,type:0,liveType:0}})
    }
    return slots
  }
  const music = strip(songs), debuff = strip(negative)
  // Sample disappearances stagger by one step, without simulated client
  // durations. No step hides the skill under inspection.
  const removed = new Set<HudSkill|undefined>()
  if (frame===1 || frame===2) removed.add(buffs[0])
  if (frame>=2 && frame<=4) removed.add(native.findLast(s=>s.id!==focus))
  if (frame===4 || frame===5) removed.add(extras.findLast(s=>s.id!==focus) ?? buffs.at(-1))
  const sample = [...buffs,...native,...extras].filter(s=>!removed.has(s))
  function split(side:'live'|'stock'|'result') {
    const normal:HudSkill[] = [], triggers:HudSkill[] = []
    for (const skill of sample) {
      const {id,rank} = skill
      const choice = selected.get(id)
      const move = side==='result' && choice && (!choice.levels || choice.levels.includes(rank.level))
      const type = side==='live' ? rank.liveType : rank.type
      if (move || type===4) triggers.push(skill)
      else normal.push(skill)
    }
    return [normal.slice(0,count),normal.slice(count),music,debuff,triggers]
  }
  return {stock:split('stock'),live:split('live'),result:split('result')}
}
