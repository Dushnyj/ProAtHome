import snapshot from '../../assets/skills/talents.json' with { type: 'json' }
import { professionGraph } from './professions.ts'

export type TalentProfile = 'scryde' | 'scryde-x-2027'
export type TalentBranch = 'attack' | 'defence' | 'master'
export interface TalentGrant {
  readonly skillId: number
  readonly level: number
  readonly minLevel: number | null
}

interface TalentCard {
  readonly cardId: number
  readonly name: string
  readonly kind: 'passive' | 'active' | 'toggle'
  readonly icon: string
  readonly requires: number | null
  /** Rank N is grants[N - 1]. Null is an investment step, not a missing DAT row. */
  readonly grants: readonly (TalentGrant | null)[]
  /** Two bounds describe a range, three or more values are explicit character levels. */
  readonly growth: readonly number[]
  /** Evidence for the link to the granted skill, not for the mere existence of the slot. */
  readonly evidence: 'wiki' | 'inferred'
}

export interface TalentSlot extends TalentCard {
  /** Final profession, or null for a common slot. Row and column are zero-based. */
  readonly classKey: string | null
  readonly branch: TalentBranch
  readonly row: number
  readonly column: number
  readonly requiredPoints: number
  readonly rowLimit: number
}

export interface TalentCatalog {
  readonly slots: readonly TalentSlot[]
  forClass(key: string): readonly TalentSlot[]
  /** Only explicit grants. The graph must not invent a growth curve or enchantment route. */
  forSkill(skillId: number, level?: number): readonly TalentSlot[]
  forIcon(icon: string): readonly TalentSlot[]
}

const rows = [
  { requiredPoints: 0, rowLimit: 8, maxRank: 4 },
  { requiredPoints: 8, rowLimit: 8, maxRank: 4 },
  { requiredPoints: 16, rowLimit: 8, maxRank: 4 },
  { requiredPoints: 24, rowLimit: 3, maxRank: 3 },
  { requiredPoints: 27, rowLimit: 1, maxRank: 1 },
  { requiredPoints: 28, rowLimit: 1, maxRank: 1 },
]
const columns = 4
const branchSize = rows.length * columns
export const talentRules = Object.freeze({
  minLevel: 40, maxPoints: 58,
  branchLimit: rows.reduce((total, row) => total + row.rowLimit, 0),
})
const empty: readonly TalentSlot[] = Object.freeze([])
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const index = (n: unknown): n is number => n === 0 || positive(n)

function check(ok: unknown, where: string): asserts ok {
  if (!ok) throw new Error('Invalid talent snapshot: ' + where)
}

/** The first grant documented for this rank; later progression belongs to the skill tree. */
export function talentGrant(slot: TalentSlot, rank: number, characterLevel: number): TalentGrant | null {
  if (!positive(rank) || rank > slot.grants.length || !positive(characterLevel) || characterLevel > 85)
    throw new RangeError('Invalid talent rank or character level')
  const grant = slot.grants[rank - 1]
  return grant && characterLevel >= Math.max(talentRules.minLevel, grant.minLevel ?? 0) ? grant : null
}

export interface TalentPick {
  readonly cardId: number
  readonly rank: number
}

/** Evaluates one build, not a combination of A/B/C. The total budget is supplied
 * explicitly: the main character's level alone does not tell us the subclass points. */
export function evaluateTalents(tree: TalentCatalog, key: string, choices: readonly TalentPick[],
  characterLevel: number, budget: number) {
  const slots = tree.forClass(key)
  if (!slots.length) throw new RangeError('Unavailable talent tree: ' + key)
  if (!positive(characterLevel) || characterLevel < talentRules.minLevel || characterLevel > 85)
    throw new RangeError('Invalid talent level')
  if (!index(budget) || budget > talentRules.maxPoints) throw new RangeError('Invalid talent budget')
  const requested = new Map(choices.map(c => [c.cardId, c.rank]))
  if (requested.size !== choices.length) throw new Error('Duplicate talent pick')
  const picks: { slot: TalentSlot; rank: number; grant: TalentGrant | null }[] = []
  let spent = 0
  for (const branch of ['attack','defence','master'] as const) {
    let points = 0
    for (const [row, rule] of rows.entries()) {
      let total = 0
      for (const slot of slots) {
        if (slot.branch !== branch || slot.row !== row || !requested.has(slot.cardId)) continue
        if (points < rule.requiredPoints) throw new Error('Locked talent row: ' + row)
        if (slot.requires !== null && !requested.has(slot.requires)) throw new Error('Missing talent prerequisite')
        const rank = requested.get(slot.cardId)!
        picks.push({ slot, rank, grant: talentGrant(slot, rank, characterLevel) })
        total += rank
      }
      if (total > rule.rowLimit) throw new RangeError('Talent row limit: ' + row)
      points += total
    }
    spent += points
  }
  if (picks.length !== choices.length) throw new RangeError('Unavailable talent for ' + key)
  if (spent > budget) throw new RangeError('Talent point budget exceeded')
  return { spent, picks }
}

function readCard(raw: unknown, cardId: number): TalentCard {
  const where = 'card ' + cardId
  check(record(raw), where)
  const { name, kind, icon, requires, evidence, growth, grants } = raw
  check(typeof name === 'string' && name.trim() && typeof icon === 'string' && /^TalentIcon_\d+$/i.test(icon), where)
  check(kind === 'passive' || kind === 'active' || kind === 'toggle', where)
  check(evidence === 'wiki' || evidence === 'inferred', where)
  check(requires === null || index(requires), where)
  check(Array.isArray(grants) && grants.length > 0 && grants.at(-1) !== null, where)
  let previous: TalentGrant | undefined
  const ranks = grants.map((grant: unknown, i) => {
    const rank = where + ', rank ' + (i + 1)
    if (grant === null && !previous) return null
    check(record(grant), rank)
    const { id, level, minLevel } = grant
    check(positive(id) && positive(level) && (minLevel === null || positive(minLevel)), rank)
    check(!previous || (previous.skillId === id && level > previous.level), rank)
    previous = Object.freeze({ skillId: id, level, minLevel })
    return previous
  })
  check(Array.isArray(growth) && growth.length !== 1 &&
    growth.every((n, i) => positive(n) && (i === 0 ? n === ranks.at(-1)?.minLevel : n > growth[i - 1])), where + ', growth')
  return { cardId, name, kind, icon, requires, evidence, growth: Object.freeze([...growth]), grants: Object.freeze(ranks) }
}

function reverseIndex(slots: readonly TalentSlot[], keys: (slot: TalentSlot) => readonly string[]) {
  const map = new Map<string, TalentSlot[]>()
  for (const slot of slots) for (const key of new Set(keys(slot))) {
    const group = map.get(key)
    if (group) group.push(slot)
    else map.set(key, [slot])
  }
  for (const group of map.values()) Object.freeze(group)
  return (key: string): readonly TalentSlot[] => map.get(key) ?? empty
}

export function readTalentCatalog(data: unknown, profile: TalentProfile): TalentCatalog {
  check(profile === 'scryde' || profile === 'scryde-x-2027', 'profile')
  check(record(data) && Array.isArray(data.cards) && Array.isArray(data.common) &&
    data.common.length === 2 * branchSize && Array.isArray(data.masters), 'shape')
  const cards = data.cards.map(readCard)
  const commonIds = new Set(data.common)
  check(commonIds.size === 2 * branchSize, 'duplicate common slot')
  const used = new Set<number>()

  function readBranch(ids: unknown, branch: TalentBranch, classKey: string | null): TalentSlot[] {
    const location = classKey ?? branch
    check(Array.isArray(ids) && ids.length === branchSize && new Set(ids).size === branchSize, location)
    return ids.map((id: unknown, i) => {
      const row = Math.floor(i / columns)
      const where = location + ', slot ' + i
      check(index(id) && commonIds.has(id) === (classKey === null), where)
      const card = cards[id]
      const { requiredPoints, rowLimit, maxRank } = rows[row]!
      check(card && card.grants.length === maxRank, where)
      check(classKey !== null || card.kind === 'passive', where)
      if (card.requires !== null) {
        const dependency = ids.indexOf(card.requires)
        check(dependency >= 0 && dependency < row * columns, where + ', prerequisite')
      }
      used.add(id)
      return Object.freeze({ ...card, branch, classKey, row, column: i % columns, requiredPoints, rowLimit })
    })
  }

  const common = [...readBranch(data.common.slice(0, branchSize), 'attack', null),
    ...readBranch(data.common.slice(branchSize), 'defence', null)]
  const slots = [...common]
  const classes = new Map<string, readonly TalentSlot[]>()
  // Validate the entire source, including the two X trees, before filtering by profile.
  const universe = professionGraph('scryde-x-2027')
  const active = professionGraph(profile)
  const keys = new Set<string>()
  for (const tree of data.masters) {
    check(record(tree), 'master tree')
    const { second, third } = tree
    check(typeof second === 'string' && typeof third === 'string' && second !== third &&
      !keys.has(second) && !keys.has(third), 'profession pair')
    const profession = universe.get(third)
    check(profession?.tier === 3 && universe.get(second)?.tier === 2 && profession.parents.includes(second),
      'invalid progression: ' + second + ' to ' + third)
    keys.add(second)
    keys.add(third)
    const master = readBranch(tree.slots, 'master', third)
    if (!active.get(third)) continue
    const treeSlots = Object.freeze([...common, ...master])
    classes.set(second, treeSlots)
    classes.set(third, treeSlots)
    slots.push(...master)
  }
  check(universe.all.every(p => p.tier !== 3 || keys.has(p.key)), 'missing master tree')
  check(used.size === cards.length, 'unused cards')
  const skills = reverseIndex(slots, slot => slot.grants.flatMap(g => g ? [String(g.skillId), g.skillId + ':' + g.level] : []))
  const icons = reverseIndex(slots, slot => [slot.icon.toLowerCase()])
  return Object.freeze({
    slots: Object.freeze(slots),
    forClass: (key: string) => classes.get(key) ?? empty,
    forSkill: (id: number, level?: number) => skills(level === undefined ? String(id) : id + ':' + level),
    forIcon: (icon: string) => icons(icon.replace(/^(?:ScrydeIcon\.)?Talent_Window\./i, '').toLowerCase()),
  })
}

const catalogs = new Map<TalentProfile, TalentCatalog>()
export function talentCatalog(profile: TalentProfile): TalentCatalog {
  const cached = catalogs.get(profile)
  if (cached) return cached
  const catalog = readTalentCatalog(snapshot, profile)
  catalogs.set(profile, catalog)
  return catalog
}
