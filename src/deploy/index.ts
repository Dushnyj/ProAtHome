import { failure } from '../messages.ts'
import { readJournal, saveJournal, snapshotOf, type Entry } from './journal.ts'
import { archiveLog, digest, gameLimit, preserve, readBackup, readGame, staleError, writeGame } from './storage.ts'
import {
  communityProfile, tabsProfile, olympiadProfile, barsProfile, chatProfile, cooldownProfile, targetProfile,
  vitalityProfile, markerProfile, isSystemMessageProfile, systemMessageProfiles, type Profile,
} from './profiles.ts'

export type { Entry } from './journal.ts'
type Root = FileSystemDirectoryHandle
type Bytes = Uint8Array<ArrayBuffer>

export interface Deployment {
  state: 'original' | 'unknown' | 'base' | 'applied' | 'reset' | 'conflict' | 'interrupted'
  baseIsOriginal: boolean
  current: Bytes
  base: Bytes
  currentHash: string
  baseHash: string
  history: Entry[]
  revision: string
  applied: unknown | null
  last: unknown | null
  canUndo: boolean
  canRestore: boolean
  canRecover: boolean
}

// A confirmation belongs to one package, installation and observed revision.
function createDeployment(profile: Profile) {
  const original = profile.originalHash
  const inspected = new WeakMap<Deployment, { root: Root; hash: string; revision: string }>()

  async function load(root: Root) {
    const { history, pending, revision } = await readJournal(root, profile)
    const { bytes: current, hash: currentHash } = await readGame(root, profile)
    const head = history[0]
    // An external copy can put an earlier build back on disk. Recognise only
    // exact outputs, never a partial match or a new file from a different client.
    let active: Entry | undefined
    if (!pending && head) {
      if (head.after === currentHash && head.snapshot !== null) active = head
      else if (currentHash !== head.base) {
        active = history.find(e => e.kind === 'apply' && e.after === currentHash && e.after !== e.base)
      }
    }
    let state: Deployment['state']
    if (pending) state = 'interrupted'
    else if (!head) state = currentHash === original ? 'original' : 'unknown'
    else if (active) state = 'applied'
    else if (currentHash !== head.base) state = 'conflict'
    else if (head.after !== head.base) state = 'reset'
    else state = currentHash === original ? 'original' : 'base'

    // An unrelated external update must be checked by the SDK, not built from an older package.
    const baseHash = state === 'conflict' ? currentHash : pending?.base ?? active?.base ?? head?.base ?? currentHash
    const base = baseHash === currentHash ? current : await readBackup(root, baseHash, profile)
    const applied = active?.snapshot ?? null
    const view: Deployment = {
      state, current, base, currentHash, baseHash, baseIsOriginal: baseHash === original,
      // Undo may have reinstated a different set. Offer that set after a launcher reset.
      revision, history, applied, last: applied ?? history.find(entry => entry.snapshot !== null)?.snapshot ?? null,
      canRestore: state === 'applied' && currentHash !== baseHash,
      canUndo: active?.kind === 'apply' && active === head &&
        (!isSystemMessageProfile(profile) || active.before !== active.after),
      canRecover: !!pending && (currentHash === pending.before || currentHash === pending.after),
    }
    inspected.set(view, { root, hash: currentHash, revision })
    return { view, pending }
  }

  async function inspect(root: Root): Promise<Deployment> {
    return (await load(root)).view
  }

  // An unreadable file cannot be inspected. Its existing journal can still
  // tell us whether a complete-set rollback needs this file. Never create
  // game folders or infer an active layer from dormant, restored history.
  async function hasUnverifiedChanges(root: Root) {
    const { history, pending } = await readJournal(root, profile)
    const head = history[0]
    return !!pending || !!head && head.after !== head.base
  }

  // A restored installation still owns its saved snapshots. Check the
  // journal without opening a large optional package just to list history.
  async function hasHistory(root: Root) {
    const { history, pending } = await readJournal(root, profile)
    return !!pending || history.length > 0
  }

  async function fresh(root: Root, expected: Deployment) {
    const old = inspected.get(expected)
    if (old?.root !== root) throw failure('Проверьте выбранную папку заново.', 'Check the selected folder again.')
    const actual = await load(root)
    if (old.revision !== actual.view.revision || old.hash !== actual.view.currentHash) throw staleError()
    return actual
  }

  // Multi-file writes stage *every* backup before touching the first game
  // file. The ordinary commit still revalidates the backup under the lock.
  async function stageBackup(root: Root, view: Deployment) {
    const checked = inspected.get(view)
    if (!checked || checked.root !== root || checked.revision !== view.revision ||
        checked.hash !== view.currentHash || await digest(view.current) !== checked.hash) throw staleError()
    await preserve(root, checked.hash, view.current, profile)
  }

  async function finish(root: Root, history: Entry[], revision: string, hash: string) {
    const next = await saveJournal(root, { pending: null, history }, revision, hash, profile)
    const confirmed = await inspect(root)
    if (confirmed.currentHash !== hash || confirmed.revision !== next) throw staleError()
    return confirmed
  }

  /** Caller owns user consent, SDK verification, and the Web Lock through final read-back. */
  async function commit(root: Root, view: Deployment, kind: Entry['kind'], output: Bytes, snapshot: unknown) {
    const { currentHash: before, baseHash: base, current, revision } = view
    const after = await digest(output)
    const pending: Entry = { kind, at: new Date().toISOString(), base, before, after, snapshot }
    // Record a new starting point with the write plan, never on inspection.
    // Reconnect a known result to its verified backup and snapshot so an undo
    // reinstates the observed bytes without treating that mod as a new base.
    let history = view.history
    const at = pending.at
    if (kind !== 'accept' && history[0]?.base !== base && view.state !== 'original') {
      history = [{ kind: 'accept', at, base, before: base, after: base, snapshot: null }, ...history]
    }
    if (view.state === 'applied' && history[0]?.after !== before) {
      history = [{ kind: 'apply', at, base, before: base, after: before, snapshot: view.applied }, ...history]
    }
    await preserve(root, before, current, profile)
    let next = revision
    if (after !== before) {
      // Persist the plan before opening a game writer. No game write on equal bytes.
      next = await saveJournal(root, { history, pending }, revision, before, profile)
      await writeGame(root, output, next, before, after, profile)
    }
    return finish(root, [pending, ...history], next, after)
  }

  async function acceptBase(root: Root, expected: Deployment): Promise<Deployment> {
    const { view } = await fresh(root, expected)
    if (view.state !== 'unknown' && view.state !== 'conflict') throw failure(
      'Нельзя принять этот файл за новую базу.',
      'This file cannot be used as the new base.')
    if (view.history.some(e => e.kind === 'apply' && e.after !== e.base && e.after === view.currentHash)) {
      throw failure(
        'Это уже изменённый пакет из истории. Верните файлы клиента через лаунчер.',
        'This package is a modified version from the history. Restore the game files using the launcher.')
    }
    return commit(root, view, 'accept', view.current, null)
  }

  async function apply(root: Root, expected: Deployment, bytes: Uint8Array, snapshot: unknown): Promise<Deployment> {
    if (!bytes.length || bytes.length > gameLimit) throw failure(
      'Недопустимый размер файла: ' + profile.filename,
      'Invalid file size: ' + profile.filename)
    const output = new Uint8Array(bytes)
    const settings = snapshotOf(snapshot, profile)
    const { view } = await fresh(root, expected)
    if (view.state === 'interrupted') {
      throw failure(
        'Сначала разберите прерванную операцию.',
        'Resolve the interrupted operation first.')
    }
    // Fixed-size texture edits preserve the package length. Re-encoding
    // localized DAT strings may change the output size in either direction.
    if (!isSystemMessageProfile(profile) && output.length !== view.base.length) throw failure(
      'Размер сборки не совпадает с базовым пакетом.',
      'The generated package size differs from the base package size.')
    if (view.state === 'applied' && JSON.stringify(view.applied) === JSON.stringify(settings) &&
        await digest(output) === view.currentHash) return view
    return commit(root, view, 'apply', output, settings)
  }

  async function undo(root: Root, expected: Deployment): Promise<Deployment> {
    const { view } = await fresh(root, expected)
    if (!view.canUndo) throw failure('Нет последнего применения для отмены.', 'There is no change to undo.')
    const before = view.history[0]!.before
    const previous = view.history[1]
    const snapshot = previous?.after === before ? previous.snapshot : null
    return commit(root, view, 'undo', await readBackup(root, before, profile), snapshot)
  }

  // Only for a DAT after a verified three-way merge. The clean file includes
  // external edits. Record the observed bytes as a prior applied version of
  // that base: undo must return those exact bytes, not the old client file.
  async function applyRebased(root: Root, expected: Deployment, clean: Uint8Array,
    result: Uint8Array, snapshot: unknown | null) {
    if (!isSystemMessageProfile(profile) || !clean.length || !result.length ||
        clean.length > gameLimit || result.length > gameLimit) throw staleError()
    const base = new Uint8Array(clean)
    const output = new Uint8Array(result)
    const settings = snapshot === null ? null : snapshotOf(snapshot, profile)
    const { view } = await fresh(root, expected)
    const head = view.history[0]
    if (view.state !== 'conflict' || !head?.snapshot || head.base === head.after) throw staleError()
    const baseHash = await digest(base)
    if (baseHash === view.currentHash || (settings === null && await digest(output) !== baseHash)) throw staleError()
    await preserve(root, baseHash, base, profile)
    return commit(root, { ...view, base, baseHash, state:'applied', applied:head.snapshot },
      settings === null ? 'restore' : 'apply', output, settings)
  }

  async function restore(root: Root, expected: Deployment): Promise<Deployment> {
    const { view } = await fresh(root, expected)
    if (!view.canRestore) throw failure(
      'Текущий файл нельзя заменять резервной копией.',
      'The current file cannot be replaced with a backup.')
    return commit(root, view, 'restore', view.base, null)
  }

  /** Reconcile either known outcome by updating the journal ONLY. A third hash is never replaced. */
  async function recover(root: Root, expected: Deployment): Promise<Deployment> {
    const { view, pending } = await fresh(root, expected)
    if (!pending || !view.canRecover) throw failure(
      'Результат операции неизвестен. Проверьте файл вручную.',
      'The operation outcome is unknown. Check the file manually.')
    await readBackup(root, pending.before, profile)
    const history = view.currentHash === pending.after ? [pending, ...view.history] : view.history
    return finish(root, history, view.revision, view.currentHash)
  }

  /** Explicit user decision only. Do not retry, accept a new base or overwrite any game file. */
  async function archiveInterrupted(root: Root, expected: Deployment): Promise<Deployment> {
    const { view, pending } = await fresh(root, expected)
    if (!pending || view.canRecover) throw failure('Сначала сверьте журнал.', 'Reconcile the journal first.')
    await archiveLog(root, view.revision, profile)
    return finish(root, view.history, view.revision, view.currentHash)
  }

  const api = Object.freeze({ inspect, stageBackup, hasUnverifiedChanges, hasHistory, acceptBase, apply,
    undo, restore, recover, archiveInterrupted })
  return { api, applyRebased }
}

function deploymentFor(profile: Profile) {
  return createDeployment(profile).api
}

function messagesFor(profile: (typeof systemMessageProfiles)['ru' | 'en']) {
  const { api, applyRebased } = createDeployment(profile)
  return Object.freeze({ ...api, applyRebased })
}

export const { inspect, stageBackup, hasUnverifiedChanges, hasHistory, acceptBase, apply, undo, restore, recover, archiveInterrupted } = deploymentFor(cooldownProfile)
export const targets = deploymentFor(targetProfile)
export const bars = deploymentFor(barsProfile)
export const vitality = deploymentFor(vitalityProfile)
export const chat = deploymentFor(chatProfile)
export const community = deploymentFor(communityProfile)
export const tabs = deploymentFor(tabsProfile)
export const olympiad = deploymentFor(olympiadProfile)
export const marker = deploymentFor(markerProfile)
export const systemMessageDeployments = Object.freeze({
  ru: messagesFor(systemMessageProfiles.ru),
  en: messagesFor(systemMessageProfiles.en),
})
