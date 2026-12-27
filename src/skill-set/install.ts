import type { SkillDatabase } from '../skills/index.ts'
import { buildSkillSet, skillChannels, type SkillSet } from './build.ts'
import { labels } from '../skill-icons/names.ts'
import { commitIconUpdate, recoverIconUpdate, stageIconUpdate, startIconUpdate, type IconStore } from '../skill-icons/transaction.ts'
import { folderStore } from '../skill-icons/folder.ts'

/** Build, verify and stage backups without touching game files. Keep the
 * returned commit under the same game-folder lock as this preparation. */
export async function stageSkillInstall(store: IconStore, db: SkillDatabase, set: SkillSet,
  revision?: string | null) {
  const request = structuredClone(set)
  const { dat,talents,pack } = skillChannels(request)
  if (!dat && !talents) throw new Error('Empty skill set; use restore instead')
  const snap = await startIconUpdate(store,dat,talents,pack)
  if (revision !== undefined && revision !== snap.revision) throw new Error('Stale icon journal')
  if (dat) for (const file of labels) {
    const bytes = await store.read('Scryde/' + file)
    if (!bytes) throw new Error('Missing label table: ' + file)
    snap.originals.set(file,bytes)
  }
  const { files, ...report } = await buildSkillSet(db,snap.originals,request)
  const commit = await stageIconUpdate(store,snap,files,report.triggerChanges.length > 0)
  return { report, commit }
}

/** One complete set per call. This layer is also usable by an isolated test store. */
export async function installSkillSet(store: IconStore, db: SkillDatabase, set: SkillSet) {
  const { report, commit } = await stageSkillInstall(store,db,set)
  const written = await commit()
  return { ...report,written }
}

export async function restoreSkillSet(store: IconStore) {
  return commitIconUpdate(store,await startIconUpdate(store,false,false),new Map())
}

/** Use the studio's existing game-folder lock, not one lock per package. */
export function skillSetFolder(root: FileSystemDirectoryHandle, db: SkillDatabase) {
  const store = folderStore(root)
  const run = <T>(task: () => Promise<T>) =>
    navigator.locks.request('pro-at-home:cooldown',{ ifAvailable:true },async lock => {
      if (!lock) throw new Error('Game folder is busy')
      return task()
    })
  return {
    apply(set: SkillSet) {
      const snapshot = structuredClone(set)
      return run(() => installSkillSet(store,db,snapshot))
    },
    restore: () => run(() => restoreSkillSet(store)),
    recover: () => run(() => recoverIconUpdate(store)),
  }
}
