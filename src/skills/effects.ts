import type { ClientSkill } from './client.ts'
import type { Profile } from './professions.ts'

type Kind = 'trigger' | 'buff' | 'debuff' | 'immunity' | 'modifier' | 'restriction'
type Mechanism = 'cast' | 'proc' | 'summon' | 'talent' | 'zone' | 'activation'

export interface EffectLink {
  readonly from: number
  readonly to: number
  readonly kind: Kind
  readonly via: Mechanism
  readonly introduced: Profile
  readonly confidence: 'inferred'
  readonly evidence: string
}

type Problem = 'missing' | 'ranks' | 'name' | 'flags'
export interface EffectConflict {
  readonly from: number
  readonly to: number
  readonly id: number
  readonly reason: Problem
}

// Observed identities in skillgrp and skillname-ru/e. Endpoint counts are independent:
// e.g. three ranks of a passive can produce a status with ten stack levels.
type Endpoint = readonly [id: number, name: string, operateType: 0 | 1 | 2, ranks?: number, isDebuff?: boolean,
  status?: { isMagic: 0 | 1 | 4; iconType: number; castRange:number }]
type Pair = readonly [source: Endpoint, target: Endpoint, kind: Kind, via: Mechanism, evidence: string]

// These are explicit hypotheses from the two descriptions, not server-side rules.
// "from" describes the cause (or modifier); "to" the result (or modified skill).
const base: readonly Pair[] = [
  [[532, 'Counter Chance', 2], [5426, 'Counter Chance', 1], 'buff', 'proc',
    'Receiving a hit can increase casting speed and reduce MP cost; both properties recur in the status.'],
  [[533, 'Counter Rapid Shot', 2], [5427, 'Counter Rapid Shot', 1], 'buff', 'proc',
    'When hit: bow attack speed; the temporary effect names bows and crossbows.'],
  [[534, 'Counter Dash', 2], [5428, 'Counter Dash', 1], 'buff', 'proc',
    'When hit: movement speed bonus; the second record grants that speed.'],
  [[651, 'Warrior Ability - Haste', 2], [5572, 'Warrior Ability - Haste', 1], 'buff', 'proc',
    'Chance on attack versus the resulting 32% attack speed bonus.'],
  [[652, 'Knight Ability - Defense', 2], [5573, 'Knight Ability - Defense', 1], 'buff', 'proc',
    'Chance on incoming attacks versus the resulting 24% bonus to both defenses.'],
  [[655, 'Enchanter Ability - Barrier', 2], [5576, 'Enchanter Ability - Barrier', 1], 'immunity', 'proc',
    'Chance on incoming attacks versus the resulting temporary invulnerability.'],
  [[755, 'Protection of Rune', 2], [5556, 'Protection of Rune', 1], 'buff', 'proc',
    'Incoming damage can trigger an additional 1000 M.Def. plus elemental resistance.'],
  [[756, 'Protection of Elemental', 2], [5557, 'Protection of Elemental', 1], 'buff', 'proc',
    'The passive describes an additional temporary elemental resistance on damage.'],
  [[757, 'Protection of Alignment', 2], [5558, 'Protection of Alignment', 1], 'buff', 'proc',
    'The passive describes a temporary alignment resistance increase on damage.'],
  [[1490, 'Healer Ability - Heal', 2], [5577, 'Healer Ability - Heal', 0], 'trigger', 'proc',
    'Incoming hit may restore HP; the second entry is an instantaneous heal.'],
  [[1491, 'Summoner Ability - Spirit', 2], [5578, 'Summoner Ability - Spirit', 1], 'buff', 'proc',
    'Incoming hit may call the spirit; the second entry lists the spirit possession bonuses.'],
  [[1542, 'Counter Critical', 1], [6059, 'Counter Critical', 1], 'buff', 'proc',
    'The 30% defensive buff can trigger the 100% melee critical damage bonus.'],
]

const scryde: readonly Pair[] = [
  [[92495, 'Mental Weakness', 2], [92502, 'Mental Weakness', 1, 1, true], 'debuff', 'proc',
    'Aggression can reduce M.Def. by 13%; the single-rank effect also specifies 13%.'],
  [[93521, 'Mental Weakness', 2, 3], [93548, 'Mental Weakness', 1, 3, true], 'debuff', 'proc',
    'The three-rank Aggression passive and effect both progress from 4% to 13% M.Def. reduction.'],
  [[93056, 'Counter Piercing', 2], [93132, 'Counter Piercing', 1], 'buff', 'proc',
    'Critical damage and MP savings are paired in both the incoming-hit passive and the effect.'],
  [[93748, 'Counter Critical', 1], [93747, 'Counter Critical', 1], 'buff', 'proc',
    'The 15% defensive buff describes a 25% melee critical damage bonus, not the 100% variant.'],
  [[93775, 'Bloody Harvest', 2], [93776, 'Bloody Harvest', 1, 1, true], 'debuff', 'proc',
    'Phantom Blades may remove Counter Critical; the paired status prevents its reapplication.'],
  [[93518, 'Final Gambit', 1, 1, false, { isMagic: 0, iconType: 2, castRange: -1 }],
    [93545, 'Final Gambit', 1, 1, false, { isMagic: 4, iconType: 2, castRange: 400 }], 'buff', 'cast',
    'The cast cleanses and grants 75% skill evasion. The native status names the same 75% evasion without the cleanse.'],
]

const sprout: Endpoint = [93869, 'Blighted Sprout', 1, 5, true]
const boar: Endpoint = [93899, 'Summon Mecha-Boar', 0]
const season: readonly Pair[] = [
  [[93863, 'Leaf Armor', 1, 1, false, { isMagic: 1, iconType: 2, castRange: -1 }],
    [93864, 'Leaf Armor', 1, 1, true, { isMagic: 0, iconType: 3, castRange: 600 }], 'debuff', 'proc',
    'The armor slows attackers’ casting and skill use; the negative status lists those delays.'],
  [[93865, "Nature's Harvest", 0, 10, false, { isMagic: 1, iconType: 1, castRange: 400 }],
    [93866, "Nature's Regeneration", 1, 10, false, { isMagic: 4, iconType: 2, castRange: -1 }], 'buff', 'cast',
    'Harvest grants HP/MP regeneration after consuming a corpse; the status gives both recovery values.'],
  [[93867, "Sprout's Hold", 1, 4, true], [93868, "Sprout's Hold", 1, 4, true], 'debuff', 'cast',
    'Caster and target descriptions both progress from a 600 to a 400 range limit.'],
  [sprout, [93870, 'Blighted Sprout', 1, 5, true], 'debuff', 'cast',
    'Casting and receiving the self-buff prohibition have the same 6–10 second progression.'],
  [sprout, [93997, 'Aftershock - Blighted Sprout', 1], 'immunity', 'cast',
    'The aftershock explicitly prevents another Blighted Sprout.'],
  [[93871, 'Torn Vine', 1, 4, true], [93872, 'Torn Vine', 1, 4, true], 'debuff', 'cast',
    'The targeted cast nullifies damage transfer; the zero-cost status describes the transfer restriction.'],
  [[93873, 'Leaf Hop', 0, 5, true], [93929, 'Leaf Hop: Exhaustion', 1, 1, true], 'restriction', 'cast',
    'Both descriptions disable only the jump component of Leaf Hop for eight seconds.'],
  [[93993, 'Stone Grip', 2, 3], [93995, 'Stone Grip', 1, 10, true], 'debuff', 'proc',
    'A proc stacks up to ten times: each stack removes 1.5% M.Def. and 30 range.'],
  [[93994, 'Petrify Guard', 2], [93996, 'Stone Bash', 1, 1, true], 'debuff', 'proc',
    'The guard may stun its attacker for three seconds; Stone Bash describes that stun.'],
  [[93992, 'Wide Cataclysm', 2, 3], [93854, 'Earth Cataclysm', 0, 8, true], 'modifier', 'talent',
    'Explicitly increases the range of Earth Cataclysm.'],
  [[93984, 'Thrifty Looter', 2, 4], [93880, 'Spoil Arrow', 0, 11], 'modifier', 'talent',
    'Explicitly reduces the MP cost of Spoil Arrow.'],
  [[93898, 'Counter Overdrive', 2], [93905, 'Counter Overdrive', 1], 'trigger', 'proc',
    'The passive and triggered effect both knock the attacker back by 150.'],
  [[93906, 'Boar Blessing', 1], boar, 'trigger', 'activation',
    'This one-rank entry explicitly activates Summon Mecha-Boar.'],
  [boar, [93900, 'Boar Blessing', 1, 3], 'buff', 'summon',
    'The summon grants HP/MP recovery and PvE damage; this three-rank blessing lists both.'],
  [[93903, 'Symbol of Critical', 0], [93904, 'Symbol of Critical', 1], 'buff', 'zone',
    'The cast creates an area raising critical chance; the status increases both chance and its cap.'],
]

function mismatch([, name, operateType, ranks = 1, isDebuff = false, status]: Endpoint,
  rows: readonly ClientSkill[] | undefined, hasEnchants:boolean): Problem | undefined {
  if (!rows?.length) return 'missing'
  if (rows.length !== ranks || new Set(rows.map(r => r.level)).size !== ranks ||
    rows.some(r => !Number.isInteger(r.level) || r.level < 1 || r.level > ranks)) return 'ranks'
  if (rows.some(r => (r.nameEn || r.nameRu) !== name)) return 'name'
  if (rows.some(r => r.operateType !== operateType || r.isDebuff !== isDebuff)) return 'flags'
  // These pairs disambiguate a status for the trigger editor. Unlike generic
  // ordinary-rank links, they describe the complete unenchanted DAT families.
  if (status) {
    if (hasEnchants || rows.some(r => r.enchantSkillLevel !== 0)) return 'ranks'
    if (rows.some(r => r.nameRu && r.nameRu !== name)) return 'name'
    if (rows.some(r => r.isMagic !== status.isMagic || r.iconType !== status.iconType ||
      r.castRange !== status.castRange)) return 'flags'
  }
  return undefined
}

export function effectGraph(skills: readonly ClientSkill[], profile: Profile) {
  const sources: [Profile, readonly Pair[]][] = [['high-five', base]]
  if (profile !== 'high-five') sources.push(['scryde', scryde])
  if (profile === 'scryde-x-2027') sources.push([profile, season])
  const ordinary = new Map<number, ClientSkill[]>()
  for (const [, pairs] of sources) for (const [source, target] of pairs) {
    ordinary.set(source[0], [])
    ordinary.set(target[0], [])
  }
  const enchanted = new Set<number>()
  for (const row of skills) {
    if (!row.enchanted) ordinary.get(row.id)?.push(row)
    else if (ordinary.has(row.id)) enchanted.add(row.id)
  }
  const links: EffectLink[] = []
  const conflicts: EffectConflict[] = []
  for (const [introduced, pairs] of sources) for (const [source, target, kind, via, evidence] of pairs) {
    const from = source[0], to = target[0]
    const before = conflicts.length
    for (const endpoint of [source, target]) {
      const id = endpoint[0]
      const reason = mismatch(endpoint, ordinary.get(id), enchanted.has(id))
      if (reason) conflicts.push(Object.freeze({ from, to, id, reason }))
    }
    if (conflicts.length === before) links.push(Object.freeze({ from, to, kind, via, evidence, introduced, confidence: 'inferred' }))
  }
  return {
    links: Object.freeze(links), conflicts: Object.freeze(conflicts),
    from: (id: number) => links.filter(link => link.from === id),
    to: (id: number) => links.filter(link => link.to === id),
  }
}
