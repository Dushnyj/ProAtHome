import type { Cells } from 'datelier/sdk'
import type { GameLanguage } from '../game-language.ts'
import type { Deployment } from '../deploy/index.ts'
import { errorText } from '../messages.ts'
import { readMessageRows } from '../system-messages/dat.ts'
import { cleanSource, stageSystemMessages } from '../system-messages/install.ts'
import type { MessageSettings } from '../system-messages/settings.ts'
import type { WorkerFailure } from './icon-runtime.ts'

export type MessageRequest =
  | { kind:'read'; language:GameLanguage; current:Deployment['current']; base:Deployment['base']
      conflict?:{ root:FileSystemDirectoryHandle; head:Deployment['history'][number] } }
  | { kind:'prepare'; language:GameLanguage; root:FileSystemDirectoryHandle; settings:MessageSettings|null
      expected:Pick<Deployment,'revision'|'currentHash'> }
  | { kind:'commit' }
export type MessageResponse = { kind:'rows'; rows:Map<number,Cells>; baseRows:Map<number,Cells>; rebased:boolean } | { kind:'ready' } |
  { kind:'complete'; written:boolean }

// The SDK and prepared build stay off the UI thread. Only the owner of the
// shared game-folder lock may request the second step of a staged operation.
export function messageProcessor() {
  let phase: 'idle'|'ready'|'done' = 'idle'
  let staged: Awaited<ReturnType<typeof stageSystemMessages>> | undefined
  return async (data:MessageRequest):Promise<MessageResponse> => {
    const previous = phase
    phase = 'done'
    if (data.kind === 'read' && previous === 'idle') {
      const {language, current, base, conflict} = data
      const {bytes,rebased} = conflict ? await cleanSource(conflict.root,language,
        {state:'conflict',history:[conflict.head],current,base}) : {bytes:base,rebased:false}
      const rows = await readMessageRows(current,language)
      const baseRows = bytes === current || (conflict && !rebased) ? rows : await readMessageRows(bytes,language)
      return {kind:'rows',rows,baseRows,rebased}
    }
    if (data.kind === 'prepare' && previous === 'idle') {
      staged = await stageSystemMessages(data.root,data.language,data.settings,data.expected)
      phase = 'ready'
      return {kind:'ready'}
    }
    if (data.kind === 'commit' && previous === 'ready' && staged) {
      await staged.commit()
      return {kind:'complete',written:staged.willWrite}
    }
    throw new Error('Unexpected SystemMsg worker command')
  }
}

export function bindMessageWorker() {
  const process = messageProcessor()
  const send = (message:MessageResponse | WorkerFailure) => globalThis.postMessage(message)
  globalThis.onmessageerror = () => {
    send({kind:'error', name:'Error', ru:'Не удалось получить данные папки.', en:'Could not receive the folder data.'})
  }
  globalThis.onmessage = async ({ data }:MessageEvent<MessageRequest>) => {
    try { send(await process(data)) }
    catch (e) {
      send({kind:'error',name:e instanceof DOMException ? e.name : 'Error',ru:errorText(e,'ru'),en:errorText(e,'en')})
    }
  }
}
