import type { GameLanguage } from '../game-language.ts'
import { systemMessageDeployments, type Deployment } from '../deploy/index.ts'
import { systemMessageProfiles } from '../deploy/profiles.ts'
import { digest, preserve, readBackup, staleError } from '../deploy/storage.ts'
import { buildSystemMessages, removePriorChanges } from './dat.ts'
import { checkLanguage, parseSettings, type MessageSettings } from './settings.ts'

type Root = FileSystemDirectoryHandle

export async function cleanSource(root: Root, language: GameLanguage,
  view: Pick<Deployment,'current'|'base'|'state'|'history'>) {
  const head = view.history[0]
  if (view.state !== 'conflict' || !head?.snapshot || head.after === head.base)
    return { bytes:view.base, rebased:false }
  const profile = systemMessageProfiles[language]
  // Use the two actual verified files, not a reconstruction of a possibly
  // older preset by today's generator. A missing backup must stop the write.
  const [base, installed] = await Promise.all([
    readBackup(root,head.base,profile), readBackup(root,head.after,profile),
  ])
  const clean = await removePriorChanges(language,base,installed,view.current)
  return { bytes:clean.bytes, rebased:clean.changes.length !== 0 }
}

type Revision = Pick<Deployment,'revision' | 'currentHash'>

/** Stage under the set-wide game folder lock. Only the returned closure can
 * perform a game write. Null removes this layer, it never resets other mods. */
export async function stageSystemMessages(root: Root, language: GameLanguage, input: MessageSettings | null,
  expected?: Revision) {
  checkLanguage(language)
  const settings = input === null ? null : parseSettings(input)
  const profile = systemMessageProfiles[language]
  const api = systemMessageDeployments[language]
  const view = await api.inspect(root)
  if (expected && (expected.revision !== view.revision || expected.currentHash !== view.currentHash))
    throw staleError()
  if (view.state === 'interrupted') throw new Error('Pending SystemMsg recovery: ' + profile.filename)

  const clean = await cleanSource(root,language,view)
  const built = settings ? await buildSystemMessages(clean.bytes,language,settings)
    : { bytes:clean.bytes, changes:[] }
  const hash = await digest(built.bytes)
  const willWrite = hash !== view.currentHash
  const snapshot = settings && built.changes.length ? { systemMessages:{language,settings} } : null
  // The merged build may equal the disk bytes exactly. Still bind the clean
  // backup to this new revision so restore remains available without a rewrite.
  if (willWrite || clean.rebased) {
    await api.stageBackup(root,view)
    if (clean.rebased) await preserve(root,await digest(clean.bytes),clean.bytes,profile)
    // Keep the installed version for field-level recovery if the launcher
    // later replaces just part of this table.
    if (snapshot) await preserve(root,hash,built.bytes,profile)
  }

  async function commit() {
    if (!willWrite && !clean.rebased) {
      const current = await api.inspect(root)
      if (current.revision !== view.revision || current.currentHash !== view.currentHash) throw staleError()
      return current
    }
    if (snapshot) await readBackup(root,hash,profile)
    if (clean.rebased) return api.applyRebased(root,view,clean.bytes,built.bytes,snapshot)
    if (!snapshot) return api.restore(root,view)
    return api.apply(root,view,built.bytes,snapshot)
  }

  return { file:profile.filename, before:view.currentHash, after:hash, willWrite,
    changesFromBase:built.changes, commit }
}

/** Standalone browser entry point. Set-wide callers use stageSystemMessages
 * inside their existing lock rather than nesting a second lock. */
export function systemMessageFolder(root: Root, language: GameLanguage) {
  checkLanguage(language)
  const api = systemMessageDeployments[language]
  const locked = <T>(run: () => Promise<T>) =>
    navigator.locks.request('pro-at-home:cooldown', {ifAvailable:true}, lock => {
      if (!lock) throw new Error('Game folder is busy')
      return run()
    })
  function apply(settings: MessageSettings | null, expected?: Revision) {
    const request = settings && parseSettings(settings)
    return locked(async () => (await stageSystemMessages(root,language,request,expected)).commit())
  }
  return {
    inspect: () => api.inspect(root),
    apply,
    restore: (expected?: Revision) => apply(null,expected),
    undo: (view: Deployment) => locked(() => api.undo(root,view)),
    recover: (view: Deployment) => locked(() => api.recover(root,view)),
  }
}
