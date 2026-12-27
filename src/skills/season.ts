import changes from '../../assets/skills/x-2027.json' with { type: 'json' }
import { label } from './anchors.ts'
import { professionGraph } from './professions.ts'
import type { TalentCatalog } from './talents.ts'
import type { ClientSkill } from './client.ts'
import { validRank, type Acquisition } from './reference.ts'

export interface SeasonClaim {
  /** Final branch shown in the season notes, not necessarily the learning profession. */
  readonly key: string
  readonly name: string
  readonly source: 'custom' | 'borrowed' | 'new-class' | 'all-classes'
  readonly minLevel: number | null
  /** Forgotten Scroll in the two itemname tables. Not a skill ID. */
  readonly itemId?: number
  /** Exact ordinary rank only when both the new teacher and the rank are resolved. */
  readonly taughtRank?: number
  readonly wikiLevels: readonly number[]
  readonly levelStatus: 'listed' | 'later-rank' | 'conflict' | 'unlisted' | 'not-compared'
  readonly binding: 'candidate' | 'ambiguous' | 'missing'
  readonly candidates: readonly number[]
  readonly note: string | null
}

type NewSkill = readonly [title: string, ids: readonly number[], evidence?: {
  note?: string
  minLevel?: number
  itemId?: number
  taughtRank?: number
}]

export function compatibleClaim(claim: SeasonClaim, skill: ClientSkill) {
  const names = [skill.nameEn,skill.nameRu].map(label)
  return claim.candidates.includes(skill.id) && (names.includes(label(claim.name)) ||
    (claim.name === 'Sweep Arrow' && names.includes('sweeper') && skill.castRange === 900) ||
    (claim.name === 'Summon Piggy Bank' && names.includes('summon mecha-boar')))
}

/** Section 9.1 highlights only some talents, not the complete trees in 11.21. */
export function seasonTalentClaims(talents: TalentCatalog) {
  return Object.freeze(changes.flatMap(({key, talents: mentions}) => mentions.map(([name, kind]) => {
    if (!name || (kind !== 'active' && kind !== 'passive')) throw new Error('Bad talent mention: ' + key)
    const alias = key === '118' && name === 'Doom Hammer'
    const title = alias ? 'Doom Hummer' : name
    const matches = talents.forClass(key).filter(t => t.branch === 'master' && label(t.name) === label(title)
      && (t.kind === 'passive') === (kind === 'passive'))
    const slot = matches.length === 1 ? matches[0] : undefined
    const skillId = slot?.grants.at(-1)?.skillId ?? null
    return Object.freeze({ key, name, kind, skillId,
      status: !slot ? 'unknown' : alias ? 'alias' : 'match' })
  })))
}
// The overview does not publish rank progressions. A card can cover several active
// versions, but related procs are separate graph edges, never extra learned ranks.
const ranger: readonly NewSkill[] = [
  ['Stone Shrapnel',[93884,93885]], ['Stone Burst',[93883]], ['Earth Lethal Shot',[93887]],
  ['Shatter Arrow',[93894,93895],{note:'The scroll does not specify which skill ID',minLevel:83,itemId:37476}],
  ['Boulder Piercer',[93888]], ['Ultimate Accuracy',[93889]],
  ['Stone Legs',[93891]], ['Mechanism Tuning',[93892]], ['Dwarven Calibration',[93890]],
  ['Steady Move',[93897]], ['Counter Overdrive',[93898]],
  ['Counter Piercing',[93056],{note:'Shared with Sagittarius',minLevel:79,taughtRank:1}],
  ['Ground Collapse',[93886]], ['Shredding',[93896]], ['Spoil Arrow',[93880]],
  ['Sweep Arrow',[93881],{note:'Sweeper, range 900; not ID 42'}],
  ['Summon Piggy Bank',[93899],{note:'Season talent name: Summon Mecha-Boar'}],
]
const rose: readonly NewSkill[] = [
  ['Boulder',[93852]], ['Stone Spike',[93851]], ['Rockfall',[93855]], ['Stone Circle',[93853]],
  ['Falling Boulder',[93860],{minLevel:81,itemId:37474,taughtRank:1}], ['Earth Cataclysm',[93854]],
  ['Fissure',[],{note:'Toxic Quake #93859 matches the analogue mechanically, not by name'}],
  ['Earth Vortex',[93857]], ['Earth Vortex Quake',[93858]], ["Nature's Vortex",[93856]],
  ["Nature's Skin",[93861]], ['Leaf Armor',[93863],{minLevel:83,itemId:37475,taughtRank:1}], ["Nature's Harvest",[93865]],
  ['Seed of Earth',[93862]], ["Nature's Cleanse",[93874]], ['Torn Vine',[93871]],
  ['Blighted Sprout',[93869]], ["Sprout's Hold",[93867]], ['Leaf Hop',[93873]],
]

export function seasonClaims(byClass: ReadonlyMap<string, readonly Acquisition[]>): readonly SeasonClaim[] {
  const graph = professionGraph('scryde-x-2027')
  const rows: SeasonClaim[] = []
  for (const { key, custom, borrowed } of changes) {
    if (graph.get(key)?.tier !== 3) throw new Error('Bad season class: ' + key)
    const lineage = graph.lineage(key).flatMap(k => byClass.get(k) ?? [])
    for (const [source, entries] of [['custom', custom], ['borrowed', borrowed]] as const) {
      for (const [name, minLevel] of entries) {
        if (typeof name !== 'string' || typeof minLevel !== 'number' ||
          !Number.isInteger(minLevel) || minLevel < 1 || minLevel > 85) throw new Error('Bad season claim: ' + key)
        const family = lineage.filter(a => a.name && label(a.name) === label(name))
        const levels = [...new Set(family.map(a => a.minLevel))].sort((a,b) => a - b)
        const same = family.filter(a => a.minLevel === minLevel)
        const ids = [...new Set((same.length ? same : family).flatMap(a => a.skillId === null ? a.candidates : [a.skillId]))]
        rows.push(Object.freeze({ key, source, name, minLevel, wikiLevels: Object.freeze(levels),
          candidates: Object.freeze(ids), note: null,
          binding: ids.length > 1 ? 'ambiguous' : ids.length ? 'candidate' : 'missing',
          levelStatus: !family.length ? 'unlisted' : !same.length ? 'conflict' :
            levels[0] === minLevel ? 'listed' : 'later-rank' }))
      }
    }
  }
  for (const [key, list] of [['tectonic-ranger', ranger], ['wild-rose', rose]] as const) {
    for (const [name, candidates, evidence] of list) {
      const {note=null,minLevel=null,...lesson} = evidence ?? {}
      rows.push(Object.freeze({ key, name, minLevel, ...lesson, source: 'new-class', wikiLevels: Object.freeze([]),
        candidates: Object.freeze(candidates), note, levelStatus: 'not-compared',
        binding: candidates.length > 1 ? 'ambiguous' : candidates.length ? 'candidate' : 'missing' }))
    }
  }
  // The announcement promises availability to every class, but does not publish
  // the exact teaching profession/rank schedule for the two new paths.
  for (const [name, id] of [['Olympiad Blessing',92497],['Block Buff',93644]] as const) {
    rows.push(Object.freeze({ key: '*', name, source: 'all-classes', minLevel: null,
      candidates: Object.freeze([id]), wikiLevels: Object.freeze([]),
      levelStatus: 'not-compared', binding: 'candidate', note: null }))
  }
  return Object.freeze(rows)
}

// Only these three primary skills have a documented teacher/level AND one
// ordinary rank in the reference client. Never infer a level from rank count.
export function seasonLessons(claims: readonly SeasonClaim[]): Acquisition[] {
  const lessons: Acquisition[] = []
  for (const claim of claims) {
    if (claim.source !== 'new-class' || claim.taughtRank === undefined) continue
    const id = claim.candidates[0]
    if (claim.minLevel === null || claim.binding !== 'candidate' || id === undefined ||
        claim.candidates.length !== 1 || !validRank(claim.taughtRank,claim.minLevel))
      throw new Error('Unresolved season lesson: '+claim.name)
    lessons.push(Object.freeze({
      key:claim.key, name:claim.name, skillId:id, level:claim.taughtRank, minLevel:claim.minLevel,
      method:claim.itemId ? 'book' : 'season', evidence:claim.itemId ? 'client-book' : 'season-level',
      ...claim.itemId && {itemId:claim.itemId}, candidates:claim.candidates,
      origin:'CUSTOM', category:null, book:null, removedAt:null, replaces:null,
    }))
  }
  return lessons
}
