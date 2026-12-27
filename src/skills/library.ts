import { fold } from '../texture-links.ts'
import { label } from './anchors.ts'
import type { ClientSkill } from './client.ts'
import type { SkillDatabase } from './database.ts'
import { effectGraph } from './effects.ts'
import { compatibleClaim } from './season.ts'
import { groupBy } from './reference.ts'
import { reviewedRoles } from './roles.ts'
import type { TalentIconUse } from './resources.ts'

export interface BindingIssue {
  readonly id: number
  readonly level: number
  readonly reason: 'missing' | 'name' | 'not-ordinary' | 'no-label'
  readonly expected: string | null
}

const rankKey = (id: number, level: number) => id + ':' + level
const itemSkill = /^(?:item skill|special ability)\s*:/i

export function talentIcons(db: SkillDatabase): TalentIconUse[] {
  return (db.talents?.slots ?? []).map(s => ({
    icon: s.icon, slot: [s.classKey ?? 'common', s.branch, s.row, s.column].join(':'),
    skillId: s.grants.find(g => g !== null)?.skillId ?? null,
  }))
}

/** Addresses and family groupings only. No implicit promotion from shared artwork or name. */
export function bindSkills(db: SkillDatabase, rows: readonly ClientSkill[]) {
  const ranks = new Map<string, ClientSkill>()
  for (const row of rows) {
    const key = rankKey(row.id, row.level)
    if (ranks.has(key)) throw new Error('Duplicate skill rank: ' + key)
    ranks.set(key, row)
  }
  const ordinary = (id: number, level: number) => {
    const r = ranks.get(rankKey(id, level))
    return r && !r.enchanted ? r : undefined
  }
  const unlinkedEnchantments = rows.filter(r => r.enchanted && !ordinary(r.id, r.enchantSkillLevel))
  const effects = effectGraph(rows, db.profile)
  const failed = new Map<string, BindingIssue>()
  function verify(id: number, level: number, expected: string | null) {
    const key = rankKey(id, level)
    const row = ranks.get(key)
    if (!row || row.enchanted) {
      failed.set(key, { id, level, reason: !row ? 'missing' : 'not-ordinary', expected })
      return
    }
    // A changed graphic is expected after a mod. Reuse an ID only with a compatible label.
    // Expertise is named after the first grade throughout the wiki.
    if (!row.nameEn && !row.nameRu) {
      failed.set(key, { id, level, reason: 'no-label', expected })
      return
    }
    if (!expected) return
    const names = [row.nameEn, row.nameRu].map(label)
    const grade = id === 239 && expected === 'Expertise D' && names.some(n => /^expertise (d|c|b|a|s|s80|s84)$/.test(n))
    if (!grade && !names.includes(label(expected))) failed.set(key, { id, level, reason: 'name', expected })
  }
  for (const a of db.acquisitions) if (a.skillId !== null) verify(a.skillId, a.level, a.name)
  for (const slot of db.talents?.slots ?? []) for (const grant of slot.grants)
    if (grant) verify(grant.skillId, grant.level, slot.name)

  const groups = groupBy(rows, r => r.id)
  function family(id: number) {
    const versions = groups.get(id)
    if (!versions) return
    const levels = [...versions].sort((a,b) => a.level - b.level)
    const routes = groupBy(levels.filter(r => r.enchanted), r => Math.floor(r.level / 100))
    return {
      id, levels, ordinary: levels.filter(r => !r.enchanted),
      routes: [...routes].map(([route, ranks]) => ({ route, ranks })),
      icons: [...groupBy(levels, r => fold(r.icon))].map(([reference, ranks]) => ({ reference, ranks })),
      talents: db.talents?.forSkill(id).filter(s =>
        s.grants.every(g => !g || !failed.has(rankKey(g.skillId, g.level)))) ?? [],
      season: db.seasonForSkill(id).filter(c => levels.some(r => !r.enchanted && compatibleClaim(c, r))),
      produces: effects.from(id), triggeredBy: effects.to(id),
    }
  }

  function inspect(id: number, level: number) {
    const skill = ranks.get(rankKey(id, level))
    if (!skill) return
    const baseRank = skill.enchanted ? skill.enchantSkillLevel : level
    const base = ordinary(id, baseRank)
    const issue = failed.get(rankKey(id, baseRank))
    const valid = base && !issue
    const learning = valid ? db.forSkill(id, baseRank) : []
    const owners = valid ? db.owners(id, baseRank) : []
    const possibleOwners = valid ? db.possibleOwners(id, baseRank) : []
    const talents = valid ? db.talents?.forSkill(id, baseRank) ?? [] : []
    const mode = skill.operateType === 2 ? 'passive' : skill.operateType === 3 ? 'toggle' :
      skill.operateType === 0 || skill.operateType === 1 ? 'active' : 'unknown'
    // The raw acquisition category stays on learning[]. Only reviewed Scryde
    // effects describe gameplay. Do not silently classify a reused or missing ID.
    const roles = valid && mode !== 'passive' && db.profile !== 'high-five' ? reviewedRoles(base,skill) : undefined
    const ordinaryRoles = roles?.ordinary ?? []
    const enchantRole = roles?.extra
    const categories = enchantRole ? [...ordinaryRoles,enchantRole] : ordinaryRoles
    return { skill, base, issue, learning, owners, possibleOwners, talents, categories, ordinaryRoles, enchantRole, mode,
      possibleItemEffect: itemSkill.test(label(skill.nameEn)) || itemSkill.test(label(skill.nameRu)),
      season: valid ? db.seasonForSkill(id).filter(c => compatibleClaim(c, base!)) : [],
      effects: effects.from(id), causedBy: effects.to(id) }
  }
  return { db, inspect, family, effects, conflicts: [...failed.values()], unlinkedEnchantments,
    skillIds: [...groups.keys()], talentIcons: talentIcons(db) }
}
