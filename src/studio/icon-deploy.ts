import type { Snapshot } from '../sets/index.ts'
import { sameSkillIcons, skillIconDefaults, type SkillIconSettings } from '../skill-icons/settings.ts'
import { sameTriggers, triggerDefaults, type TriggerSettings } from '../triggers/settings.ts'
import { folderStore } from '../skill-icons/folder.ts'
import { inspectIconUpdate, paths } from '../skill-icons/transaction.ts'
import { failure } from '../messages.ts'

import { datWorker, type WorkerFailure } from './icon-runtime.ts'

type Log = Awaited<ReturnType<typeof inspectIconUpdate>>
export type IconStatus = Log | { state:'error'; revision:null; dat:false; talents:false; pack:false; triggers:false }
export type SkillEdits = SkillIconSettings & { readonly triggers?: TriggerSettings }
export type IconAction = 'apply' | 'restore' | 'recover'
export type IconRequest = {
  kind:'prepare'
  root:FileSystemDirectoryHandle
  revision:string | null
  request:{ kind:'apply'; settings:SkillEdits } | { kind:'restore' | 'recover' }
} | { kind:'commit' }
type Result = { kind:'ready' } | { kind:'complete'; status:Log; written:string[] }
export type IconResponse = Result | WorkerFailure

export const noIcons = { state:'none', revision:null, dat:false, talents:false, pack:false, triggers:false } as const satisfies IconStatus

export async function inspectIcons(root: FileSystemDirectoryHandle): Promise<IconStatus> {
  try { return await inspectIconUpdate(folderStore(root)) }
  catch { return { state:'error', revision:null, dat:false, talents:false, pack:false, triggers:false } }
}

type Selection = Pick<Snapshot, 'skillIcons' | 'skillIconsEnabled'> & Partial<Pick<Snapshot,'triggers'|'triggersEnabled'>>
// Disabled drafts stay in the set. They must never leak into a build when
// another channel still needs skillgrp.dat.
export function skillEdits(set:Selection):SkillEdits {
  const icons = set.skillIconsEnabled ? set.skillIcons : skillIconDefaults
  return {...icons,triggers:set.triggersEnabled ? set.triggers ?? triggerDefaults : triggerDefaults}
}
// An installed journal does not by itself identify a saved browser set. Trust
// only an in-session comparison for the same folder and same journal revision.
export function nextIconAction(status: IconStatus, set: Selection, applied?: SkillEdits): IconAction | null {
  if (status.state === 'pending') return 'recover'
  if (status.state === 'error') return null
  const wanted = skillEdits(set)
  if (wanted.skills.length || wanted.talents.length || wanted.triggers?.length)
    return applied && sameSkillIcons(applied,wanted) &&
      sameTriggers(applied.triggers ?? triggerDefaults,wanted.triggers ?? triggerDefaults) ? null : 'apply'
  return status.state === 'installed' ? 'restore' : null
}

/** A complete set restores any previously applied channel that it omits. */
export function iconPaths(status: IconStatus, desired?: SkillEdits) {
  const files = []
  if (status.dat || desired?.skills.length || desired?.triggers?.length) files.push(paths.dat)
  if (status.pack || desired?.skills.length) files.push(paths.pack)
  if (status.talents || desired?.talents.length) files.push(paths.talents)
  return files
}

export function staleIconLog() {
  return failure('Журнал умений изменился. Проверьте папку заново.', 'The skill journal changed. Check the folder again.')
}

/** The worker retains all source and built bytes during the other mods' preflight.
 * Closing the worker without sending commit only discards a prepared build. */
export async function deployIcons(root: FileSystemDirectoryHandle, revision: string | null, kind: IconAction,
  settings: SkillEdits, beforeCommit: () => Promise<void>) {
  const stopped = failure('Обработка умений остановлена. Проверьте журнал умений.',
    'The skill worker stopped. Check the skill journal.')
  const {send,close} = datWorker<IconRequest,Result>('icon-deploy', stopped, {ru:'Умения',en:'Skills'})
  try {
    const prepared = await send({kind:'prepare',root,revision,request:kind === 'apply' ? {kind,settings} : {kind}})
    if (prepared.kind !== 'ready') throw stopped
    await beforeCommit()
    const result = await send({kind:'commit'})
    if (result.kind !== 'complete') throw stopped
    return result
  } finally { close() }
}
