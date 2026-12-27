import type { ClientSkill } from './client.ts'
import type { SkillDatabase } from './database.ts'
import { bindSkills } from './library.ts'
import { ownership } from './ownership.ts'

/** One binding to the unmodified client for the two editors. The class of
 * the cause makes an effect discoverable, never learned or writable. */
export function skillDirectory(db: SkillDatabase, rows: readonly ClientSkill[]) {
  const lib = bindSkills(db,rows)
  const owners = ownership(db)
  const playerIds = new Set<number>()
  for (const a of db.acquisitions) if (a.skillId !== null) playerIds.add(a.skillId)
  for (const s of db.season) for (const id of s.candidates) playerIds.add(id)
  for (const slot of db.talents?.slots ?? []) for (const grant of slot.grants) if (grant) playerIds.add(grant.skillId)
  const sources = new Map<number, Set<string>>()
  for (const link of lib.effects.links) {
    playerIds.add(link.from)
    playerIds.add(link.to)
    // A talent changing another skill or the activation of an existing
    // effect does not establish a new origin for the target.
    if (link.kind === 'modifier' || link.via === 'activation') continue
    const keys = sources.get(link.to) ?? new Set<string>()
    for (const rank of lib.family(link.from)!.ordinary) {
      const info = lib.inspect(link.from,rank.level)!
      if (info.issue || !info.base || info.possibleItemEffect) continue
      for (const key of owners(info)) keys.add(key)
    }
    if (keys.size) sources.set(link.to,keys)
  }
  const triggerIds = new Set(playerIds)
  for (const row of rows) if (row.isMagic === 4) triggerIds.add(row.id)
  const sourceClasses = (id:number) => [...(sources.get(id) ?? [])]
  return {lib, owners, playerIds, triggerIds, sourceClasses}
}

export type SkillDirectory = ReturnType<typeof skillDirectory>
