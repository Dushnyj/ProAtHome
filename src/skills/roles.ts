import registry from '../../assets/skills/roles.json' with { type: 'json' }
import { label } from './anchors.ts'
import type { ClientSkill } from './client.ts'

// These answer "what does the skill do?", independently of cast type, how it
// was learned, its class and whether it is toggled or a triggered effect.
export const skillRoles = [
  'ATTACK','BUFF','DEBUFF','HEAL','MP','CP','CLEANSE','REVIVE','SUMMON','MOVE','TRANSFORM','UTILITY',
] as const
export type SkillRole = typeof skillRoles[number]

function role(key:string):SkillRole {
  const match = skillRoles.find(v => v === key)
  if (!match) throw new Error('Unknown skill role: ' + key)
  return match
}

interface Entry {
  name:string
  roles:readonly SkillRole[]
  routes:ReadonlyMap<number,SkillRole>
}

const index = new Map<number,Entry>()
for (const row of registry) {
  const roles = Object.freeze(row.roles.map(role))
  const name = label(row.name)
  if (!Number.isSafeInteger(row.id) || row.id <= 0 || !name || index.has(row.id) ||
      !roles.length || new Set(roles).size !== roles.length || roles.includes('UTILITY') && roles.length !== 1)
    throw new Error('Invalid skill role entry: ' + row.id)
  const routes = new Map<number,SkillRole>()
  for (const [key,value] of Object.entries(row.routes ?? {})) {
    const extra = role(value)
    if (!/^[1-9]\d*$/.test(key) || roles.includes(extra)) throw new Error('Invalid enchant role: ' + row.id)
    routes.set(Number(key),extra)
  }
  index.set(row.id,{name,roles,routes})
}

/** Names guard against client ID reuse. Never transfer a role by matching a
 * name or icon alone: different IDs can share both and have different effects. */
export function reviewedRoles(base:ClientSkill, skill:ClientSkill) {
  const entry = index.get(base.id)
  if (!entry || entry.name !== label(base.nameEn) && entry.name !== label(base.nameRu)) return
  const extra = skill.enchanted ? entry.routes.get(Math.floor(skill.level/100)) : undefined
  return { ordinary:entry.roles, extra }
}
