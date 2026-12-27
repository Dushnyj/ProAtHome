import type { Pixels } from 'utx-engine'
import { fold, parseReference } from '../texture-links.ts'
import { indexResources, readSkills, type SkillDatabase } from '../skills/index.ts'
import { planSkillIcons, requireApproval, type IconTarget } from '../skill-icons/plan.ts'
import { buildIconPackage, packageName, packageFile } from '../skill-icons/package.ts'
import { buildTalentIcons, type TalentIconChange } from '../skill-icons/talent.ts'
import { datFile, labels, talentFile } from '../skill-icons/names.ts'
import { planTriggers, type TriggerTarget } from '../triggers/index.ts'
import { writeSkillGroup, type DatIconChange } from '../skills/skillgrp.ts'

export interface SkillIconSet {
  readonly skills: readonly (IconTarget & { readonly image: Pixels })[]
  readonly talents: readonly TalentIconChange[]
}

export interface SkillSet extends SkillIconSet {
  readonly triggers?: readonly TriggerTarget[]
}

export function skillChannels(request: SkillSet) {
  if (!Array.isArray(request.skills) || !Array.isArray(request.talents) ||
      (request.triggers !== undefined && !Array.isArray(request.triggers))) throw new Error('Invalid skill set')
  const pack = request.skills.length > 0
  return { dat:pack || !!request.triggers?.length, pack, talents:request.talents.length > 0 }
}

function ownsReference(path: string) {
  return parseReference(path)?.name === fold(packageName)
}

/** Re-read the built DAT and resolve its actual strings against the built UTX.
 * No alias, accidentally retained reference or unreachable export is accepted. */
async function verifyLinks(dat: Uint8Array, pkg: Uint8Array, changes: readonly DatIconChange[], count: number) {
  const rows = await readSkills(new Map([[datFile,dat]]))
  const selected = rows.filter(r => ownsReference(r.icon) || ownsReference(r.iconPanel))
  const index = indexResources(selected, new Map([[packageFile,pkg]]))
  const key = (id: number, level: number, field: string) => [id,level,field].join(':')
  const expected = new Map(changes.map(c => [key(c.id,c.level,c.field),c.after]))
  for (const link of index.links) {
    if (link.field === 'talent' || !ownsReference(link.reference)) continue
    const slot = key(link.skill.id,link.skill.level,link.field)
    if (link.match.status !== 'exact' || link.reference !== expected.get(slot))
      throw new Error('Unverified DAT/UTX link: ' + slot)
    expected.delete(slot)
  }
  if (expected.size || index.textures.length !== count) throw new Error('Incomplete DAT/UTX links')
}

/** Input and output keys are basenames, never paths provided by a set. Pass the
 * clean baseline (possibly already modded by the user), not the last output. */
export async function buildSkillSet(db: SkillDatabase, originals: ReadonlyMap<string,Uint8Array>,
  request: SkillSet) {
  const channels = skillChannels(request)
  const { skills, talents, triggers = [] } = structuredClone(request)
  const sources = new Map<string,Uint8Array>()
  for (const [file, bytes] of originals) {
    const name = fold(file)
    if (sources.has(name)) throw new Error('Duplicate input: ' + file)
    sources.set(name,bytes)
  }
  function input(file: string) {
    const bytes = sources.get(fold(file))
    if (!bytes) throw new Error('Missing input: ' + file)
    return new Uint8Array(bytes)
  }
  const files = new Map<string,Uint8Array>()
  const datChanges: DatIconChange[] = []
  const tables = new Map<string,Uint8Array>()
  if (channels.dat) {
    if (channels.pack && sources.has(fold(packageFile))) throw new Error('Package name is occupied: ' + packageFile)
    for (const name of [datFile,...labels]) tables.set(name,input(name))
  }
  const talent = talents.length ? buildTalentIcons(db,input(talentFile),talents) : null
  if (talent?.changes.length) files.set(talentFile,talent.bytes)
  const rows = channels.dat ? await readSkills(tables) : []
  if (channels.pack && rows.some(s => ownsReference(s.icon) || ownsReference(s.iconPanel)))
    throw new Error('Original DAT already refers to ' + packageName)
  const impacts = planSkillIcons(db,rows,skills)
  requireApproval(impacts)
  const triggerImpacts = planTriggers(db,rows,triggers)
  const triggerChanges = triggerImpacts.flatMap(t => t.changes)
  const pkg = channels.pack ? await buildIconPackage(skills.map(s => s.image)) : null
  if (pkg) {
    for (const [i,plan] of impacts.entries()) {
      const after = packageName + '.' + pkg.paths[i]!
      for (const { id,level,field,before } of plan.rows) datChanges.push({ id,level,field,before,after })
    }
    files.set(packageFile,pkg.bytes)
  }
  if (channels.dat) {
    // Both planners see the original row. Only the merged plan is ever encoded.
    const dat = await writeSkillGroup(tables.get(datFile)!,[...datChanges,...triggerChanges])
    if (pkg) await verifyLinks(dat,pkg.bytes,datChanges,pkg.textureCount)
    files.set(datFile,dat)
  }
  return { files, impacts, datChanges, triggerImpacts, triggerChanges,
    textureCount:pkg?.textureCount ?? 0, talentChanges:talent?.changes ?? [] }
}
