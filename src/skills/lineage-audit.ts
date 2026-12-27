import { label } from './anchors.ts'
import type { ClientSkill } from './client.ts'
import type { SkillDatabase } from './database.ts'
import { bindSkills } from './library.ts'
import { groupBy, type Acquisition } from './reference.ts'
import { talentGrant, talentRules, type TalentSlot } from './talents.ts'

const rankKey = (id:number, level:number) => id+':'+level
const addresses = (row:Acquisition) => row.skillId === null ? [] :
  [String(row.skillId), rankKey(row.skillId,row.level)]

// Keep distinct evidence rows even when their physical ID and rank coincide.
function sameRows<T>(expected:readonly T[], actual:readonly T[]) {
  if (expected.length !== actual.length) return false
  const found = new Set(actual)
  return found.size===expected.length && expected.every(row=>found.has(row))
}

// Independent oracle: start with *all* eligible teachers, then discard a
// source only if a later applicable replacement targets it. No use of
// learned(), lineage(), reverse indices or the order of the wiki export.
function survivors(source:readonly Acquisition[], tier:number, level:number, transfers:boolean) {
  const rows = source.filter(r=>r.minLevel<=level && (r.removedAt===null || r.removedAt>tier)
    && (transfers || r.method!=='transfer'))
  const upgrades = rows.filter(r=>r.replaces)
  if (!upgrades.length) return rows
  const targets = groupBy(upgrades,r=>label(r.replaces!))
  const teachers = new Map([...new Set(source.map(r=>r.key))].map((k,i)=>[k,i]))
  return rows.filter(r=>!r.name || !targets.get(label(r.name))?.some(u=>u.key===r.key
    ? u.minLevel>r.minLevel && u.skillId!==null && r.skillId!==null && u.skillId!==r.skillId
    : teachers.get(u.key)!>teachers.get(r.key)!))
}

type Owners = Map<string,Set<string>>
function record(index:Owners, address:string, key:string) {
  const keys = index.get(address) ?? new Set<string>()
  keys.add(key)
  index.set(address,keys)
}

/** Offline-only cross-check, not an additional source of class assignments.
 * Issues are inconsistencies. Gaps describe what a valid snapshot cannot prove. */
export function auditLineages(db:SkillDatabase, rows?:readonly ClientSkill[]) {
  const { graph, acquisitions, talents } = db
  const issues:string[] = []
  const checks = { professions:graph.all.length, views:0, reverse:0, transferOffers:0,
    talentSlots:0, grants:0, investments:0, client:!!rows }
  const direct = groupBy(acquisitions,r=>r.key)
  const expectedOwners:Owners = new Map(), historical:Owners = new Map()
  const slots = talents?.slots ?? []
  const inferred = slots.filter(s=>s.evidence==='inferred')
  const gaps = {
    partialNodes:graph.all.filter(p=>!p.wiki || !direct.has(p.key)).map(p=>p.key),
    earlyLevels:acquisitions.filter(r=>r.minLevel<graph.get(r.key)!.minLevel),
    unresolved:acquisitions.filter(r=>r.skillId===null),
    inferredTalents:inferred.map(({classKey,cardId,name,grants})=>({classKey,cardId,name,grants})),
    season:db.season.filter(s=>s.binding!=='candidate' || s.levelStatus==='conflict' || s.levelStatus==='unlisted'),
  }
  function routes(key:string):string[][] {
    const parents = graph.get(key)!.parents
    return parents.length ? parents.flatMap(parent=>routes(parent).map(path=>path.concat(key))) : [[key]]
  }
  const taught = (key:string) => direct.get(key) ?? []
  for (const a of acquisitions) {
    if (a.method==='transfer') checks.transferOffers++
    if (a.skillId!==null && !a.candidates.includes(a.skillId)) issues.push('Unproven ID: '+a.key+' '+a.skillId+':'+a.level)
  }
  for (const p of graph.all) {
    const paths = routes(p.key)
    const shared = paths[0]!.filter(k=>paths.every(path=>path.includes(k)))
    const branches = paths.length>1 ? [shared,...paths] : [shared]
    for (const path of branches) {
      const source = path.flatMap(taught)
      const via = path===shared ? {} : {via:path[0]!}
      const modes = source.some(r=>r.method==='transfer') ? [false,true] : [false]
      for (const includeTransfers of modes) for (let level=p.minLevel;level<=85;level++) {
        const view = db.forClass(p.key,{level,includeTransfers,...via})
        const expected = survivors(source,p.tier,level,includeTransfers)
        checks.views++
        if (!sameRows(expected,view.rows) || !sameRows(expected.filter(r=>r.key===p.key),view.direct) ||
          !sameRows(expected.filter(r=>r.key!==p.key),view.inherited))
          issues.push('Learning: '+path.join('/')+' at '+level+(includeTransfers?' with transfers':''))
      }
    }
  }

  const classes = graph.all.filter(p=>p.tier===3).map(p=>{
    const paths = routes(p.key)
    const sources = [...new Set(paths.flat())]
    const profiles = paths.map(path=>{
      const source = path.flatMap(taught)
      const available = survivors(source,p.tier,85,false)
      const offers = survivors(source,p.tier,85,true).filter(r=>r.method==='transfer')
      return {path, available, offers, keys:new Set(available.flatMap(addresses))}
    })
    // Alternative teachers may grant the same physical rank; intersect
    // identities, not the names of the teachers, on the two Kamael paths.
    const common = [...profiles[0]!.keys].filter(k=>profiles.every(branch=>branch.keys.has(k)))
    for (const k of common) record(expectedOwners,k,p.key)
    for (const k of sources.flatMap(taught).flatMap(addresses)) record(historical,k,p.key)
    const branchSlots = slots.filter(s=>s.classKey===null || s.classKey===p.key)
    for (const key of [p.key,...p.parents])
      if (!sameRows(branchSlots,db.forClass(key).talents)) issues.push('Talent branch: '+key)
    const season = db.season.filter(s=>s.key==='*'||s.key===p.key)
    if (!sameRows(season,db.forClass(p.key).season)) issues.push('Season branch: '+p.key)
    return {
      key:p.key,name:p.name,partial:sources.some(key=>gaps.partialNodes.includes(key)),
      sources:sources.map(key=>({key,name:graph.get(key)!.name,entries:taught(key).length})),
      routes:profiles.map(({path,available,offers})=>({path,ordinary:available.length,transferOffers:offers.length,
        unresolved:available.filter(a=>a.skillId===null).length})),
      skills:common.filter(k=>!k.includes(':')).length,ranks:common.filter(k=>k.includes(':')).length,
      talents:branchSlots.length,inferred:branchSlots.filter(s=>s.evidence==='inferred').length,
      seasonal:season.filter(s=>s.key===p.key).length,
    }
  })

  const client = rows ? bindSkills(db,rows) : undefined
  if (client) {
    for (const c of client.conflicts) issues.push('DAT '+c.reason+': '+rankKey(c.id,c.level))
    for (const s of db.season) if (s.binding==='candidate')
      for (const id of s.candidates) if (!client.family(id)?.season.includes(s)) issues.push('Season DAT: '+s.key+' '+id)
  }
  const talentKeys = new Map<string,Set<TalentSlot>>()
  for (const slot of slots) {
    checks.talentSlots++
    for (const [index, grant] of slot.grants.entries()) {
      const rank = index+1
      if (!grant) {
        checks.investments++
        if (talentGrant(slot,rank,85)) issues.push('Talent investment: '+slot.cardId+' '+rank)
        continue
      }
      checks.grants++
      const first = Math.max(grant.minLevel ?? 0,talentRules.minLevel)
      const key = rankKey(grant.skillId,grant.level)
      if (first>85 || talentGrant(slot,rank,first-1) || talentGrant(slot,rank,first)!==grant)
        issues.push('Talent level: '+slot.cardId+' '+key)
      if (client && client.inspect(grant.skillId,grant.level)?.mode!==slot.kind)
        issues.push('Talent mode: '+slot.cardId+' '+key)
      for (const k of [String(grant.skillId),key]) {
        const expected = talentKeys.get(k) ?? new Set<TalentSlot>()
        expected.add(slot)
        talentKeys.set(k,expected)
      }
    }
  }
  for (const claim of db.seasonTalents)
    if (claim.skillId===null || !talents?.forSkill(claim.skillId).some(s=>s.classKey===claim.key))
      issues.push('Season talent: '+claim.key+' '+claim.name)
  // Include client-only ranks so a leaked owner/talent is caught even if
  // there is no corresponding row in the source trees.
  const keys = new Set([...historical.keys(),...talentKeys.keys()])
  for (const r of rows ?? []) {
    keys.add(String(r.id))
    keys.add(rankKey(r.id,r.level))
  }
  for (const key of keys) {
    const [id,level] = key.split(':').map(Number)
    checks.reverse++
    if (!sameRows([...(expectedOwners.get(key)??[])],db.owners(id!,level))) issues.push('Owners: '+key)
    if (!sameRows([...(historical.get(key)??[])],db.possibleOwners(id!,level))) issues.push('Historical owners: '+key)
    if (talents && !sameRows([...(talentKeys.get(key)??[])],talents.forSkill(id!,level)))
      issues.push('Talent sources: '+key)
  }
  return {profile:db.profile,classes,checks,issues,gaps}
}
