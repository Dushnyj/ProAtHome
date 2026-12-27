import { skillDatabase } from '../../src/skills/index.ts'
import { errorText } from '../../src/messages.ts'
import { decodeSkillIcons } from '../../src/skill-icons/settings.ts'
import { folderStore } from '../../src/skill-icons/folder.ts'
import { stageSkillInstall } from '../../src/skill-set/install.ts'
import { decodeTriggers, triggerDefaults } from '../../src/triggers/settings.ts'
import { inspectIconUpdate, recoverIconUpdate, stageIconUpdate, startIconUpdate } from '../../src/skill-icons/transaction.ts'
import type { IconRequest, IconResponse } from './icon-deploy.ts'

/** One short-lived worker per confirmation. The caller owns the lock and the
 * permission grant. Nothing here tries to acquire either a second time. */
async function prepare({ root, revision, request }: Extract<IconRequest, { kind:'prepare' }>) {
  const store = folderStore(root)
  if (request.kind === 'recover') {
    const current = await inspectIconUpdate(store)
    if (revision !== current.revision || current.state !== 'pending') throw new Error('Stale icon journal')
    return async () => {
      await recoverIconUpdate(store,revision)
      return { status:await inspectIconUpdate(store), written:[] }
    }
  }
  async function stage() {
    if (request.kind === 'apply') {
      const {triggers = triggerDefaults,...icons} = request.settings
      const set = {...decodeSkillIcons(icons),triggers:decodeTriggers(triggers)}
      return (await stageSkillInstall(store,skillDatabase('scryde-x-2027'),set,revision)).commit
    }
    const snap = await startIconUpdate(store,false,false)
    if (snap.revision !== revision) throw new Error('Stale icon journal')
    return stageIconUpdate(store,snap,new Map())
  }
  const commit = await stage()
  return async () => {
    const written = await commit()
    return { status:await inspectIconUpdate(store), written }
  }
}

export function bindIconDeploy() {
  let phase: 'idle' | 'busy' | 'ready' | 'done' = 'idle'
  let commit: Awaited<ReturnType<typeof prepare>> | undefined
  const send = (message: IconResponse) => globalThis.postMessage(message)
  globalThis.onmessageerror = () => {
    phase = 'done'
    send({ kind:'error', name:'Error', ru:'Не удалось передать папку обработчику. Подключите папку заново.',
      en:'Could not pass the folder to the worker. Reconnect your game folder.' })
  }
  globalThis.onmessage = async ({ data }: MessageEvent<IconRequest>) => {
    try {
      if (data.kind === 'prepare' && phase === 'idle') {
        phase = 'busy'
        commit = await prepare(data)
        phase = 'ready'
        send({ kind:'ready' })
        return
      }
      if (data.kind !== 'commit' || phase !== 'ready' || !commit) throw new Error('Unexpected icon worker command')
      phase = 'done'
      send({ kind:'complete', ...await commit() })
    } catch (e) {
      phase = 'done'
      send({ kind:'error', name:e instanceof DOMException ? e.name : 'Error', ru:errorText(e,'ru'), en:errorText(e,'en') })
    }
  }
}
