import { label } from './anchors.ts'
import { scryde } from './matching.ts'
import { professionGraph, type Profile } from './professions.ts'
import { highFive, groupBy, type Acquisition } from './reference.ts'
import { seasonClaims, seasonLessons, seasonTalentClaims, type SeasonClaim } from './season.ts'
import { talentCatalog } from './talents.ts'

export interface LearnOptions {
  readonly level?: number
  readonly via?: string
  /** Optional offers are not automatically learned. */
  readonly includeTransfers?: boolean
}

let classic: readonly Acquisition[] | undefined
let wiki: readonly Acquisition[] | undefined

function build(profile: Profile) {
  const graph = professionGraph(profile)
  classic ??= highFive()
  const reference = profile === 'high-five' ? classic : (wiki ??= scryde(classic))
  const talents = profile === 'high-five' ? null : talentCatalog(profile)
  // Compare season notes to the wiki before supplementing it, not to themselves.
  const season: readonly SeasonClaim[] = profile === 'scryde-x-2027' ?
    seasonClaims(groupBy(reference, a => a.key)) : Object.freeze([])
  const acquisitions = season.length ? Object.freeze([...reference,...seasonLessons(season)]) : reference
  const direct = groupBy(acquisitions, a => a.key)
  const seasonTalents = profile === 'scryde-x-2027' && talents ? seasonTalentClaims(talents) : []
  const seasonByClass = groupBy(season, x => x.key)
  const seasonalBySkill = new Map<number, SeasonClaim[]>()
  for (const claim of season) for (const id of claim.candidates) {
    const group = seasonalBySkill.get(id) ?? []
    group.push(claim)
    seasonalBySkill.set(id, group)
  }

  /** Keep all actual rank edges, not just the highest one. Replacements can
   * also be taught by the same profession at a later level. */
  function learned(key: string, options: LearnOptions = {}): Acquisition[] {
    const route = graph.lineage(key, options.via)
    const tier = graph.get(key)!
    const level = options.level ?? 85
    if (!Number.isInteger(level) || level < tier.minLevel || level > 85)
      throw new RangeError('Level not available for ' + key)
    let available: Acquisition[] = []
    for (const step of route) {
      const current = (direct.get(step) ?? []).filter(a => a.minLevel <= level &&
        (a.removedAt === null || a.removedAt > tier.tier) && (options.includeTransfers || a.method !== 'transfer'))
      available.push(...current)
      const replacements = groupBy(current.filter(a => a.replaces), a => label(a.replaces!))
      if (!replacements.size) continue
      available = available.filter(a => {
        const changes = a.name && replacements.get(label(a.name))
        if (!changes) return true
        // A shared title alone is not a replacement. Within one tier require
        // a documented later upgrade to a distinct, resolved physical ID.
        return a.key === step && !changes.some(next => a.minLevel < next.minLevel &&
          a.skillId !== null && next.skillId !== null && a.skillId !== next.skillId)
      })
    }
    return available
  }

  type Owners = Map<string, Set<string>>
  const reverse: Owners = new Map()
  const historical: Owners = new Map()
  function remember(index: Owners, identity: string, key: string) {
    const owners = index.get(identity) ?? new Set<string>()
    owners.add(key)
    index.set(identity, owners)
  }
  function identities(a: Acquisition): string[] {
    return a.skillId === null ? [] : [String(a.skillId), a.skillId + ':' + a.level]
  }
  for (const p of graph.all) {
    if (p.tier !== 3) continue
    // Intersect physical identities rather than profession keys: two routes can
    // grant the same rank through different teachers (Trooper and Warder).
    const paths = graph.paths(p.key)
    const active = paths.map(path => new Set(learned(p.key, { via: path[0]! }).flatMap(identities)))
    for (const k of active[0]!) if (active.every(set => set.has(k))) remember(reverse, k, p.key)
    for (const step of new Set(paths.flat())) {
      for (const a of direct.get(step) ?? []) for (const k of identities(a)) remember(historical, k, p.key)
    }
  }
  const ownersOf = (map: Owners) => (id: number, rank?: number) =>
    [...(map.get(rank === undefined ? String(id) : id + ':' + rank) ?? [])]
  const bySkill = groupBy(acquisitions.filter(a => a.skillId !== null), a => a.skillId!)
  return Object.freeze({
    profile, graph, acquisitions, season, seasonTalents, talents, learned,
    /** Ordinary skill tree only. Talents and season notes are conditional and queried separately. */
    owners: ownersOf(reverse),
    /** Includes replaced ranks, optional transfers and either path into Inspector. */
    possibleOwners: ownersOf(historical),
    forSkill: (id: number, rank?: number) => (bySkill.get(id) ?? []).filter(s => rank === undefined || s.level === rank),
    seasonForSkill: (id: number) => (seasonalBySkill.get(id) ?? []).slice(),
    forClass(key: string, options: LearnOptions = {}) {
      const rows = learned(key, options)
      return {
        profession: graph.get(key)!, rows,
        inherited: rows.filter(a => a.key !== key),
        direct: rows.filter(a => a.key === key),
        talents: talents?.forClass(key) ?? [],
        // Season cards refer to a branch, not necessarily a currently teachable rank.
        season: [...(seasonByClass.get(key) ?? []), ...(graph.get(key)!.tier >= 2 ? seasonByClass.get('*') ?? [] : [])]
          .filter(c => c.minLevel === null || options.level === undefined || c.minLevel <= options.level),
      }
    },
  })
}

export type SkillDatabase = ReturnType<typeof build>
const databases = new Map<Profile, SkillDatabase>()
export function skillDatabase(profile: Profile): SkillDatabase {
  let db = databases.get(profile)
  if (!db) {
    db = build(profile)
    databases.set(profile, db)
  }
  return db
}
