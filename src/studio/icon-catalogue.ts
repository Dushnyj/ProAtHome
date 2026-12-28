import { resize } from 'utx-engine/transfer'
import { indexResources, readSkills, skillDatabase, type SkillRole } from '../skills/index.ts'
import { skillDirectory } from '../skills/directory.ts'
import { triggerEntries } from '../triggers/catalogue.ts'
import type { ClientSkill } from '../skills/client.ts'
import { talentIconImpact } from '../skill-icons/talent.ts'
import { parseReference } from '../texture-links.ts'
import { datFile, talentFile } from '../skill-icons/names.ts'

export interface IconRank {
  level: number
  base: number
  owners: string[]
  icon: number
  panel: number | null
  installedIcon?: number
  installedPanel?: number
}
// is_magic is a client enum, not a boolean. Unknown codes must not leak into spells.
export type CastKind = 'physical' | 'magic' | 'music' | 'other'
function castKind(value:number): CastKind {
  switch (value) {
    case 0: return 'physical'
    case 1: return 'magic'
    case 3: return 'music'
    default: return 'other'
  }
}
export interface IconCard {
  id: number
  card: number | null
  nameRu: string
  nameEn: string
  categories: string[]
  routeRoles?: Record<number,SkillRole>
  casts: CastKind[]
  classes: string[]
  possible: string[]
  ranks: IconRank[]
  related: number[]
  branch: string
}
export interface TriggerRank extends IconRank {
  type: number
  liveType: number
  variants?: {path:string; icon:number}[]
}
export interface TriggerCard extends IconCard {
  category: 'buff' | 'native'
  ranks: TriggerRank[]
  seasonalClasses: string[]
  talentCards: number[]
  produces: number[]
  triggeredBy: number[]
  linkNames?: Record<number,string>
  sourceClasses?: string[]
}
export type ArtLocation = readonly [sheet:number, offset:number, length:number]
export interface IconCatalogue {
  cards: IconCard[]
  triggers: TriggerCard[]
  art: Uint8Array[]
  pendingArt?: Map<number,ArtLocation>
}

type Baseline = (kind:'dat'|'talents', live:Uint8Array) => Promise<Uint8Array>

export async function makeCatalogue(dat: Map<string,Uint8Array>,
  load: (names: string[]) => Promise<Map<string,Uint8Array>>, baseline?:Baseline) {
  const db = skillDatabase('scryde-x-2027')
  const live = dat.get(datFile)!
  const base = baseline ? await baseline('dat',live) : live
  const rows = await readSkills(new Map(dat).set(datFile,base))
  // Class and level selection must refer to the unmodified rows. The live
  // package may have collapsed originally distinct images into one override.
  const installed = base !== live ? new Map((await readSkills(new Map([[datFile,live]])))
    .map(r => [r.id + ':' + r.level,r])) : undefined
  const directory = skillDirectory(db,rows)
  const {lib, owners, playerIds, sourceClasses} = directory
  const cards: IconCard[] = []
  const refs = new Map<string,number>()
  function image(path: string, side: 32 | 64 = 32) {
    const key = side + ':' + path.toLowerCase()
    if (!refs.has(key)) refs.set(key,refs.size)
    return refs.get(key)!
  }
  function rankFor(r:ClientSkill, keys:string[]) {
    const rank:IconRank = {level:r.level, base:r.enchanted ? r.enchantSkillLevel : 0, owners:keys,
      icon:image(r.icon), panel:parseReference(r.iconPanel) ? image(r.iconPanel) : null}
    const actual = installed?.get(r.id + ':' + r.level)
    if (actual && actual.icon !== r.icon) rank.installedIcon = image(actual.icon)
    if (actual && actual.iconPanel !== r.iconPanel) rank.installedPanel = image(actual.iconPanel)
    return rank
  }
  const classes = db.graph.all.filter(p => p.tier === 3).map(p => p.key)
  for (const id of playerIds) {
    const family = lib.family(id)
    const first = family?.ordinary[0]
    if (!family || !first) continue
    const ranks: IconRank[] = []
    const possible = new Set<string>()
    const roles = new Set<SkillRole>()
    const types = new Set<'PASSIVE' | 'TOGGLE' | 'EFFECT' | 'GRANT'>()
    const routeRoles:Record<number,SkillRole> = {}
    const casts = new Set<CastKind>()
    for (const r of family.levels) {
      const match = lib.inspect(id,r.level)!
      if (!match.base || match.issue || !r.icon || !r.nameEn && !r.nameRu) continue
      const keys = [...owners(match)]
      for (const k of keys) possible.add(k)
      for (const k of match.ordinaryRoles) roles.add(k)
      if (match.enchantRole) routeRoles[Math.floor(r.level/100)] = match.enchantRole
      if (match.talents.length) types.add('GRANT')
      if (match.mode !== 'passive') casts.add(castKind(r.isMagic))
      if (match.mode === 'passive') types.add('PASSIVE')
      if (match.mode === 'toggle') types.add('TOGGLE')
      ranks.push(rankFor(r,keys))
    }
    if (!ranks.length) continue
    if (family.triggeredBy.length) types.add('EFFECT')
    cards.push({ id, card:null, nameRu:first.nameRu, nameEn:first.nameEn,
      categories:[...roles,...types], casts:[...casts], classes:[...new Set([...possible,...sourceClasses(id)])], possible:[...possible], ranks,
      ...Object.keys(routeRoles).length && {routeRoles},
      related:[...new Set([...family.produces.map(e => e.to),...family.triggeredBy.map(e => e.from)])], branch:'' })
  }
  const seen = new Set<number>()
  for (const s of db.talents!.slots) {
    if (seen.has(s.cardId)) continue
    seen.add(s.cardId)
    const group = talentIconImpact(db,s.cardId)
    const grant = s.grants.at(-1)!
    const current = lib.inspect(grant.skillId,grant.level)
    const keys = new Set(db.talents!.slots.filter(t => t.cardId === s.cardId).map(t => t.classKey))
    const possible = group.classKeys.filter(k => classes.includes(k))
    cards.push({ id:grant.skillId, card:s.cardId, nameRu:current?.skill.nameRu || s.name, nameEn:s.name,
      categories:[s.branch], casts:[], classes:classes.filter(k => keys.has(null) || keys.has(k)), possible,
      ranks:[{level:grant.level,base:0,owners:possible,icon:image('ScrydeIcon.' + group.path,64),panel:null}],
      related:[...group.cardIds], branch:s.branch })
  }
  // Use one pool of pixels, including native effects which are not learned
  // skills. The editable category is determined by the base, never live edits.
  const triggers:TriggerCard[] = []
  for (const e of triggerEntries(directory)) {
    if (e.category !== 'buff' && e.category !== 'native') continue
    const keys = [...e.classes]
    const ranks = e.levels.map(r => ({
      ...rankFor(r,keys),type:r.isMagic,liveType:installed?.get(r.id + ':' + r.level)?.isMagic ?? r.isMagic,
    }))
    const related = [...e.produces,...e.triggeredBy]
    const linkNames: Record<number,string> = {}
    for (const id of related) {
      const first = lib.family(id)?.ordinary[0]
      if (first) linkNames[id] = first.nameEn || first.nameRu
    }
    const searchable = e.category === 'native' ? [...new Set([...keys,...e.sourceClasses])] : keys
    triggers.push({ id:e.id,card:null,nameRu:e.nameRu,nameEn:e.nameEn,category:e.category,ranks,
      categories:[...e.roles],classes:searchable,possible:keys,casts:[castKind(ranks[0]!.type)],branch:'',
      ...e.sourceClasses.length && {sourceClasses:[...e.sourceClasses]}, ...related.length && {linkNames},
      seasonalClasses:[...e.seasonalClasses],talentCards:[...e.talentCards],
      produces:[...e.produces],triggeredBy:[...e.triggeredBy],related })
  }
  // Resource names from a DAT are not paths and cannot expand the folder read scope.
  const allowed = ['Icon','ScrydeIcon','BranchSys','BranchSys2','ScrydeBranchTex2','ProAtHome_Icons']
  const paths = [...refs.keys()].map(k=>k.slice(3))
  const packages = new Set(paths.map(path => parseReference(path)?.name))
  const files = await load(allowed.filter(n => packages.has(n.toLowerCase())).map(n => n + '.utx'))
  const talents = files.get(talentFile)
  const original = talents && baseline ? await baseline('talents',talents) : talents
  const resources = indexResources([],files)
  // An unqualified native effect can match multiple, visually different
  // groups in one UTX. Expose both exact paths for inspection, never choose
  // a winner based on export order or assign it to the active effect.
  for (const card of triggers) if (card.category==='native') for (const rank of card.ranks) {
    const path = paths[rank.icon]!
    const ref = resources.resolve(path)
    if (ref.reason !== 'object-ambiguous' || ref.candidates.length > 8) continue
    const owner = parseReference(path)!.name
    const variants = ref.candidates.filter(c=>!c.issue && resources.resolve(owner+'.'+c.path).target===c)
      .map(c=>({path:c.path,icon:image(owner+'.'+c.path)}))
    if (variants.length>1) rank.variants = variants
  }
  const entries = [...refs.keys()].map(k => ({ side:Number(k.slice(0,2)), path:k.slice(3) }))
  function decode(resources:ReturnType<typeof indexResources>,path:string,side:number) {
    const ref = resources.resolve(path)
    if (!ref.target) return new Uint8Array()
    const src = resources.pixels(ref.target)
    if (src.width === side && src.height === side) return src.rgba
    const fitted = resize(src,side,side,'fit',true)
    if (!('rgba' in fitted)) throw new Error('Expected colour icon')
    return fitted.rgba
  }
  const art = entries.map(({side,path}) => decode(resources,path,side))
  if (original && original !== talents) {
    const stock = indexResources([],new Map([[talentFile,original]]))
    const byKey = new Map<number,number>()
    for (const card of cards) if (card.card !== null) {
      const rank = card.ranks[0]!
      const key = rank.icon
      if (!byKey.has(key)) {
        const bytes = decode(stock,entries[key]!.path,64)
        const liveBytes = art[key]!
        const same = bytes.length === liveBytes.length && bytes.every((v,i) => v === liveBytes[i])
        byKey.set(key,same ? key : art.push(bytes) - 1)
      }
      rank.icon = byKey.get(key)!
      if (rank.icon !== key) rank.installedIcon = key
    }
  }
  const data:IconCatalogue = {cards,triggers,art}
  return {data,keys:[...refs.keys()]}
}
