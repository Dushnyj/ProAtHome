import type { Cells } from 'datelier/sdk'
import { systemMessageDeployments, type Deployment } from '../deploy/index.ts'
import { staleError } from '../deploy/storage.ts'
import { gameFiles, type GameLanguage } from '../game-language.ts'
import { errorText, failure } from '../messages.ts'
import type { Snapshot } from '../sets/index.ts'
import { messagesFor } from '../sets/messages.ts'
import { planMessages, same } from '../system-messages/plan.ts'
import { generateMessages } from '../system-messages/presets.ts'
import { gameLanguage } from './i18n.ts'
import { datWorker } from './icon-runtime.ts'
import type { MessageRequest, MessageResponse } from './message-client-worker.ts'

type Selection = Pick<Snapshot, 'systemMessages' | 'systemMessagesEnabled'>
type Root = FileSystemDirectoryHandle
type Preview = Extract<MessageResponse, {kind:'rows'}>
type Checked = {
  language:GameLanguage
  view?:Deployment
  preview?:Preview
  issue?:unknown
  unverified?:boolean
}
const empty:ReadonlyMap<number,Cells> = new Map()
const stopped = failure('Не удалось обработать системные сообщения. Проверьте папку игры.',
  'Could not process system messages. Check your game folder.')
const workerForMessages = () => datWorker<MessageRequest,MessageResponse>('system-messages',stopped,
  {ru:'Системные сообщения',en:'System messages'})

async function read(root:Root, language:GameLanguage, view:Deployment, worker:typeof workerForMessages) {
  const {send,close} = worker()
  try {
    const {current,base,history,state} = view
    const head = history[0]
    const conflict = state === 'conflict' && head?.snapshot && head.after !== head.base ? {root,head} : undefined
    const result = await send({kind:'read',language,current,base,...(conflict && {conflict})})
    if (result.kind !== 'rows') throw stopped
    return result
  } finally { close() }
}

// Exactly one game language is in scope. Even before a pending folder check
// completes, a language switch invalidates all old rows and recovery actions.
export class MessageClient {
  private readonly worker:typeof workerForMessages
  constructor(worker = workerForMessages) { this.worker = worker }
  private checked:Checked | undefined
  private get current() { return this.checked?.language === gameLanguage() ? this.checked : undefined }
  get filename() { return gameFiles[gameLanguage()].systemMessages }
  get view() { return this.current?.view }
  get issue() { return this.current?.issue }
  get rows():ReadonlyMap<number,Cells> { return this.current?.preview?.rows ?? empty }
  get baseRows():ReadonlyMap<number,Cells> { return this.current?.preview?.baseRows ?? empty }
  get applied() { return this.view?.state === 'applied' }
  get canRestore() { return !!this.view?.canRestore || !!this.current?.preview?.rebased }
  get unverified() { return !!this.current?.unverified }
  get interrupted() { return this.view?.state === 'interrupted' }

  reset() { this.checked = undefined }
  needsCheck(needed:boolean) {
    return !this.current || (needed && !this.view && !this.issue)
  }
  blocked(set:Selection) {
    return this.unverified || this.interrupted || (set.systemMessagesEnabled && !this.view)
  }
  change(set:Selection): 'apply'|'restore'|null {
    const language = gameLanguage()
    const rules = set.systemMessagesEnabled ? generateMessages(language,messagesFor(set.systemMessages)) : []
    const restore = this.canRestore ? 'restore' : null
    if (!rules.length) return restore
    const preview = this.current?.preview
    if (!preview) return 'apply'
    // Compare the effective plan, not the name of the preset or a serialized
    // snapshot. An override may do nothing in this locale or on this base.
    const {baseRows,rows,rebased} = preview
    let edits
    try { edits = planMessages([...baseRows.values()],language,rules) }
    catch {
      // The confirmed worker preflight reports the exact incompatible ID
      // and field, before any file of a mixed set is published.
      return 'apply'
    }
    if (!edits.length) return restore
    if (!this.applied || rebased) return 'apply'
    const changes = new Map(edits.map(e => [e.id,e.values]))
    // Rows omitted from a new preset must also revert to their base values.
    for (const [id,base] of baseRows) {
      const current = rows.get(id)
      const values = changes.get(id)
      if (!current || !same(current,values ? {...base,...values} : base,Object.keys(base))) return 'apply'
    }
    return null
  }

  async check(root:Root, needed:boolean) {
    const language = gameLanguage()
    const api = systemMessageDeployments[language]
    const previous = this.current
    let next:Checked = {language}
    try {
      // Inspect a journal even on the home screen so applying a different
      // complete set restores an omitted mod. No history: do not open its DAT.
      if (needed || await api.hasUnverifiedChanges(root)) {
        const view = await api.inspect(root)
        if (previous?.view?.revision === view.revision && previous.view.currentHash === view.currentHash) return false
        if (view.state === 'interrupted') next = {language,view}
        else next = {language,view,preview:await read(root,language,view,this.worker)}
      }
    } catch (issue) {
      // An unreadable journal must block a whole-set write. A missing DAT
      // with no prior edits may only block the system-messages mod itself.
      const unverified = await api.hasUnverifiedChanges(root).catch(() => true)
      if (previous?.issue && errorText(previous.issue,'en') === errorText(issue,'en') &&
          previous.unverified === unverified) return false
      next = {language,issue,unverified}
    }
    if (language !== gameLanguage()) return false
    this.checked = next
    return !previous || !!previous.view || !!previous.issue || !!next.view || !!next.issue
  }

  // Recheck even a no-op before publishing another mod: a different tab
  // may have installed a message layer while the confirmation was visible.
  async verify(root:Root, required = true) {
    const api = systemMessageDeployments[gameLanguage()]
    const view = this.view
    if (!view || (!required && !this.canRestore)) {
      if (!await api.hasUnverifiedChanges(root)) return
      if (!view) throw staleError()
    }
    const now = await api.inspect(root)
    if (view.revision !== now.revision || view.currentHash !== now.currentHash) throw staleError()
  }

  async prepare(root:Root, action:'apply'|'restore', set:Selection) {
    const view = this.view
    const language = gameLanguage()
    if (!view || this.interrupted || (action === 'restore' && !this.canRestore)) throw staleError()
    const {send,close} = this.worker()
    try {
      const expected = {revision:view.revision,currentHash:view.currentHash}
      const settings = action === 'apply' ? messagesFor(set.systemMessages) : null
      const prepared = await send({kind:'prepare',root,language,expected,settings})
      if (prepared.kind !== 'ready') throw stopped
      const commit = async () => {
        if (view !== this.view) throw staleError()
        const result = await send({kind:'commit'})
        if (result.kind !== 'complete') throw stopped
        return result.written
      }
      return {commit,close}
    } catch (e) { close(); throw e }
  }

  async reconcile(root:Root, action:'undo'|'recover'|'archive') {
    const view = this.view
    if (!view) throw staleError()
    const api = systemMessageDeployments[gameLanguage()]
    if (action === 'undo') return api.undo(root,view)
    if (action === 'recover') return api.recover(root,view)
    return api.archiveInterrupted(root,view)
  }
}
