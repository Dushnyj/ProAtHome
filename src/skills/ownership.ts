import type { bindSkills, SkillDatabase } from './index.ts'

/** The class list used for consent is identical in the browser and the writer. */
export function ownership(db: SkillDatabase) {
  const finals = db.graph.all.filter(c => c.tier === 3).map(c => c.key)
  return (info: NonNullable<ReturnType<ReturnType<typeof bindSkills>['inspect']>>) => {
    const potential = new Set([...info.owners, ...info.possibleOwners])
    for (const key of [...info.season.map(s => s.key), ...info.talents.map(s => s.classKey)]) {
      if (key === '*' || key === null) for (const k of finals) potential.add(k)
      else potential.add(key)
    }
    return potential
  }
}
