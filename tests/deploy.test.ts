import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inspect, apply, restore, undo, acceptBase, recover, archiveInterrupted, hasUnverifiedChanges, hasHistory, targets, bars, marker, community, tabs, chat, vitality } from '../src/deploy/index.ts'
import { gameLimit } from '../src/deploy/storage.ts'
import { barsProfile, markerProfile } from '../src/deploy/profiles.ts'
import { errorText } from '../src/messages.ts'

const path = 'SysTextures/L2_SkillTime.utx'
const journal = '_ProAtHome/cooldown.json'
const backup = (sha: string) => '_ProAtHome/backups/' + sha + '.bin'
const bytes = (v: number) => new Uint8Array(8).fill(v)
const A = { name: 'Основной', settings: { percent: true } }
const B = { name: 'Второй', settings: { percent: false } }

// The selected file remains readable until close: FSA swaps in the staged data then.
class Directory {
  files = new Map([[path, bytes(1)]])
  oversized = new Set<string>()
  folders = new Set(['SysTextures'])
  lookups = new Set<string>()
  commits: string[] = []
  onWrite?: (key: string) => void
  onCommit?: (key: string) => void
  root = this.directory('')

  private directory(prefix: string): FileSystemDirectoryHandle {
    const missing = () => { throw new DOMException('Missing', 'NotFoundError') }
    const child = (name: string) => {
      assert(!/[\\/]/.test(name) && name !== '..' && name !== '.')
      const key = prefix + name
      this.lookups.add(key)
      return key
    }
    const owner = this
    return {
      kind: 'directory',
      async getDirectoryHandle(name: string, opts?: FileSystemGetDirectoryOptions) {
        const key = child(name)
        if (owner.files.has(key)) throw new DOMException('Not a directory', 'TypeMismatchError')
        if (opts?.create) owner.folders.add(key)
        if (!owner.folders.has(key)) missing()
        return owner.directory(key + '/')
      },
      async getFileHandle(name: string, opts?: FileSystemGetFileOptions) {
        const key = child(name)
        if (owner.folders.has(key)) throw new DOMException('Not a file', 'TypeMismatchError')
        if (opts?.create && !owner.files.has(key)) owner.files.set(key, bytes(0).slice(0, 0))
        if (!owner.files.has(key)) missing()
        return {
          kind: 'file',
          async getFile() {
            if (!owner.files.has(key)) missing()
            if (owner.oversized.has(key)) return { name, size: gameLimit + 1 }
            return new File([owner.files.get(key)!], name)
          },
          async createWritable() {
            let data: Uint8Array<ArrayBuffer> | undefined
            return {
              async write(chunk: Uint8Array) {
                data = new Uint8Array(chunk)
                owner.onWrite?.(key)
              },
              async close() {
                assert(data)
                owner.files.set(key, data)
                owner.commits.push(key)
                owner.onCommit?.(key)
              },
              async abort() { data = undefined },
            }
          },
        }
      },
    } as unknown as FileSystemDirectoryHandle
  }
  get writes() { return this.commits.filter(k => k === path).length }
}

test('inspection does not create files, identify an arbitrary UTX as original, or accept a stale check', async () => {
  const d = new Directory()
  const view = await inspect(d.root)
  assert.equal(view.state, 'unknown')
  assert.equal(view.baseIsOriginal, false)
  assert.equal(d.files.size, 1)
  await assert.rejects(apply(d.root, view, new Uint8Array(0), A))
  await assert.rejects(restore(d.root, view))
  d.files.set(path, bytes(8))
  await assert.rejects(acceptBase(d.root, view))
  await assert.rejects(apply(d.root, view, bytes(2), A))
  assert.equal(d.commits.length, 0)
  d.files.delete(path)
  await assert.rejects(inspect(d.root))
  assert(!d.files.has(path))
})

test('an absent managed package needs reconciliation, not a silently incomplete rollback', async () => {
  const d = new Directory(), root = d.root
  assert.equal(await hasUnverifiedChanges(root), false)
  assert.equal(d.folders.size, 1)
  assert.equal(d.files.size, 1)
  const base = await acceptBase(root, await inspect(root))
  assert.equal(await hasUnverifiedChanges(root), false)
  const active = await apply(root, base, bytes(2), A)
  d.files.delete(path)
  await assert.rejects(inspect(root))
  assert.equal(await hasUnverifiedChanges(root), true)
  assert.equal(await targets.hasUnverifiedChanges(root), false)
  assert(!d.files.has(path))
  d.files.set(path, active.current)
  await restore(root, active)
  d.files.delete(path)
  assert.equal(await hasUnverifiedChanges(root), false)
  assert.equal(await hasHistory(root), true, 'A restored snapshot still belongs in version history')
  assert(!d.files.has(path))
  assert.equal(d.writes, 2)
})

test('apply from one base, switch sets, deduplicate, undo, restore, and reapply after a launcher reset', async () => {
  const d = new Directory(), root = d.root
  const ready = await acceptBase(root, await inspect(root))
  assert.equal(ready.state, 'base')
  const first = await apply(root, ready, bytes(2), A)
  assert.equal(first.state, 'applied')
  assert.deepEqual(first.base, bytes(1))
  assert.deepEqual(first.current, bytes(2))
  assert.deepEqual(first.applied, A)
  assert(first.canUndo && first.canRestore)
  assert.deepEqual(d.files.get(backup(ready.currentHash)), bytes(1))
  assert(d.commits.indexOf(backup(ready.currentHash)) < d.commits.indexOf(path))
  const again = await apply(root, first, bytes(2), A)
  assert.equal(again.revision, first.revision)
  assert.equal(d.writes, 1)
  const second = await apply(root, again, bytes(3), B)
  assert.deepEqual(second.base, bytes(1))
  assert.deepEqual(second.applied, B)
  assert.deepEqual(d.files.get(backup(first.currentHash)), bytes(2))
  const previous = await undo(root, await inspect(root))
  assert.deepEqual(previous.current, bytes(2))
  assert.deepEqual(previous.applied, A)
  assert(!previous.canUndo)
  await assert.rejects(restore(root, first), 'old history even though the same UTX bytes are active')
  const restored = await restore(root, previous)
  assert.equal(restored.state, 'base')
  assert.deepEqual(restored.current, bytes(1))
  assert.equal(restored.applied, null)
  assert.deepEqual(restored.history.map(r => r.kind), ['restore', 'undo', 'apply', 'apply', 'accept'])
  await apply(root, restored, bytes(2), A)
  d.files.set(path, bytes(1))
  const reset = await inspect(root)
  assert.equal(reset.state, 'reset')
  assert.deepEqual(reset.last, A)
  assert(!reset.canRestore && !reset.canUndo)
  assert.equal((await apply(root, reset, bytes(2), A)).state, 'applied')
  // Count failed lookups too: neither inspection nor a write should probe other client paths.
  for (const key of d.lookups) {
    assert(key === 'SysTextures' || key === path || key === '_ProAtHome' || key.startsWith('_ProAtHome/'),
      'Unexpected client lookup: ' + key)
  }
})

test('interrupted undo and restore before close leave the last applied set recoverable', async () => {
  for (const action of [undo, restore]) {
    const d = new Directory(), root = d.root
    const base = await acceptBase(root, await inspect(root))
    const current = await apply(root, base, bytes(2), A)
    d.onWrite = key => { if (key === path) throw new Error('simulated interruption') }
    await assert.rejects(action(root, current))
    assert.deepEqual(d.files.get(path), bytes(2))
    assert.equal(d.writes, 1)
    const pending = await inspect(root)
    assert.equal(pending.state, 'interrupted')
    assert(pending.canRecover)
    const reconciled = await recover(root, pending)
    assert.deepEqual(reconciled.applied, A)
    assert.equal(d.writes, 1)
  }
})

test('one application preserves a compatible non-stock package without an earlier approval or extra journal write', async () => {
  const d = new Directory(), root = d.root
  const view = await inspect(root)
  assert.equal(view.state, 'unknown')
  assert.equal(d.commits.length, 0)
  const applied = await apply(root, view, bytes(2), A)
  assert.deepEqual(d.commits, [backup(view.currentHash), journal, path, journal])
  assert.deepEqual(applied.base, bytes(1))
  assert.deepEqual(applied.applied, A)
  assert.deepEqual((await undo(root, applied)).current, bytes(1))
})

test('a different client version does not inherit the old rollback target', async () => {
  const d = new Directory(), root = d.root
  const first = await acceptBase(root, await inspect(root))
  const installed = await apply(root, first, bytes(2), A)
  d.files.set(path, bytes(4))
  const conflict = await inspect(root)
  assert.equal(conflict.state, 'conflict')
  assert(!conflict.canUndo && !conflict.canRestore)
  assert.deepEqual(conflict.base, bytes(4))
  await assert.rejects(restore(root, installed))
  await assert.rejects(undo(root, conflict))
  await assert.rejects(apply(root, conflict, new Uint8Array(7), A))
  assert.equal(d.writes, 1)
  assert.deepEqual(conflict.last, A)
  const next = await apply(root, conflict, bytes(5), B)
  assert.deepEqual(next.history.map(e => e.kind), ['apply', 'accept', 'apply', 'accept'])
  assert.deepEqual(next.history[2]?.snapshot, A)
  assert.deepEqual(d.files.get(backup(first.baseHash)), bytes(1))
  assert.deepEqual(d.files.get(backup(conflict.currentHash)), bytes(4))
  assert.deepEqual((await restore(root, next)).current, bytes(4))
})

test('a known older result keeps its original restore point and snapshot, never the undo of a different file', async () => {
  for (const updated of [false, true]) {
    const d = new Directory(), root = d.root
    const first = await apply(root, await inspect(root), bytes(2), A)
    if (updated) d.files.set(path, bytes(4))
    const second = await apply(root, await inspect(root), bytes(3), B)
    d.files.set(path, bytes(2))
    const old = await inspect(root)
    assert.equal(old.state, 'applied')
    assert.equal(old.canUndo, false)
    assert.equal(old.canRestore, true)
    assert.equal(old.baseHash, first.baseHash)
    assert.deepEqual(old.applied, A)
    await assert.rejects(undo(root, old))
    await assert.rejects(acceptBase(root, old))
    assert.equal(d.writes, 2)
    const next = await apply(root, old, bytes(5), B)
    assert.equal(next.baseHash, first.baseHash)
    const reverted = await undo(root, next)
    assert.deepEqual(reverted.current, bytes(2))
    assert.deepEqual(reverted.applied, A)
    assert.deepEqual((await restore(root, reverted)).current, bytes(1))
    if (updated) assert.deepEqual(d.files.get(backup(second.baseHash)), bytes(4))
    d.files.set(path, bytes(3))
    assert.deepEqual((await restore(root, await inspect(root))).current, updated ? bytes(4) : bytes(1))
  }
})

test('a known older result with a corrupt original backup cannot be silently promoted to the base', async () => {
  const d = new Directory(), root = d.root
  const first = await apply(root, await inspect(root), bytes(2), A)
  await apply(root, first, bytes(3), B)
  d.files.set(path, bytes(2))
  const old = await inspect(root)
  d.files.set(backup(first.baseHash), bytes(9))
  const writes = d.commits.length
  await assert.rejects(apply(root, old, bytes(4), B))
  await assert.rejects(restore(root, old))
  assert.equal(d.commits.length, writes)
  assert.deepEqual(d.files.get(path), bytes(2))
})

test('an interrupted application to an externally changed file cannot cross the new rollback boundary', async () => {
  for (const stage of ['before', 'after']) {
    const d = new Directory(), root = d.root
    await apply(root, await inspect(root), bytes(2), A)
    d.files.set(path, bytes(4))
    const changed = await inspect(root)
    const stop = (key: string) => { if (key === path) throw new Error('simulated interruption') }
    if (stage === 'before') d.onWrite = stop
    else d.onCommit = stop
    await assert.rejects(apply(root, changed, bytes(5), B), /interruption/)
    delete d.onWrite
    delete d.onCommit
    const pending = await inspect(root)
    assert.equal(pending.state, 'interrupted')
    await assert.rejects(apply(root, pending, bytes(7), A))
    const writes = d.writes
    const done = await recover(root, pending)
    assert.equal(d.writes, writes)
    assert.deepEqual(done.base, bytes(4))
    assert.deepEqual(done.applied, stage === 'before' ? null : B)
    if (stage === 'after') assert.deepEqual((await restore(root, done)).current, bytes(4))
    else assert.equal(done.canRestore, false)
  }
})

test('a game write interrupted at close is reconciled by hash without a second write', async () => {
  for (const stage of ['before', 'after', 'different']) {
    const d = new Directory(), root = d.root
    const base = await acceptBase(root, await inspect(root))
    const stop = (key: string) => { if (key === path) throw new Error('simulated interruption') }
    if (stage === 'before') d.onWrite = stop
    else d.onCommit = stop
    await assert.rejects(apply(root, base, bytes(2), A))
    if (stage === 'different') d.files.set(path, bytes(3))
    const pending = await inspect(root)
    assert.equal(pending.state, 'interrupted')
    assert(!pending.canRestore && !pending.canUndo)
    await assert.rejects(apply(root, pending, bytes(3), B))
    await assert.rejects(acceptBase(root, pending))
    const writes = d.writes
    if (stage === 'different') {
      assert(!pending.canRecover)
      await assert.rejects(recover(root, pending))
      const log=d.files.get(journal)
      const conflict=await archiveInterrupted(root,pending)
      assert.deepEqual(d.files.get('_ProAtHome/interruptions/'+pending.revision+'.json'),log)
      assert.equal(conflict.state,'conflict')
      assert.equal(conflict.canRestore,false)
      await assert.rejects(apply(root,conflict,new Uint8Array(7),B))
      await acceptBase(root,conflict)
      assert.deepEqual(d.files.get(path), bytes(3))
    } else {
      assert(pending.canRecover)
      await assert.rejects(archiveInterrupted(root,pending))
      const done = await recover(root, pending)
      assert.equal(done.state, stage === 'before' ? 'base' : 'applied')
      assert.deepEqual(done.applied, stage === 'before' ? null : A)
    }
    assert.equal(d.writes, writes)
  }
})

test('racing writes, missing or corrupt backups and invalid journals cannot trigger a blind replacement', async () => {
  const d = new Directory(), root = d.root
  const first = await acceptBase(root, await inspect(root))
  d.onWrite = key => { if (key === path) d.files.set(path, bytes(9)) }
  await assert.rejects(apply(root, first, bytes(2), A))
  assert.deepEqual(d.files.get(path), bytes(9))
  assert.equal(d.writes, 0)

  const e = new Directory()
  const ready = await acceptBase(e.root, await inspect(e.root))
  const applied = await apply(e.root, ready, bytes(2), A)
  e.files.delete(backup(ready.baseHash))
  await assert.rejects(restore(e.root, applied))
  e.files.set(backup(ready.baseHash), bytes(9))
  await assert.rejects(restore(e.root, applied))
  e.files.set(backup(ready.baseHash), bytes(1))
  e.files.set(journal, bytes(4))
  await assert.rejects(restore(e.root, applied))
  assert.equal(e.writes, 1)
  assert.deepEqual(e.files.get(path), bytes(2))
})

test('only the inspected client, revision and serializable settings can be committed', async () => {
  const d = new Directory(), other = new Directory()
  const first = await inspect(d.root)
  await assert.rejects(acceptBase(other.root, first))
  assert.equal(other.commits.length, 0)
  const ready = await acceptBase(d.root, first)
  await assert.rejects(apply(d.root, ready, bytes(2), null))
  await assert.rejects(apply(d.root, ready, bytes(2), { text: 'a'.repeat(65536) }))
  await assert.rejects(apply(d.root, ready, new Uint8Array(7), A))
  assert.equal(d.writes, 0)
  const next = await apply(d.root, ready, bytes(2), A)
  await apply(d.root, next, bytes(3), B)
  d.files.set(path, bytes(2))
  const old = await inspect(d.root)
  assert.equal(old.state, 'applied')
  await assert.rejects(acceptBase(d.root, old))
  assert.equal(d.writes, 2)
})

test('remember the active snapshot across a no-op set switch, undo and launcher reset', async () => {
  const d = new Directory(), root = d.root
  const ready = await acceptBase(root, await inspect(root))
  const first = await apply(root, ready, bytes(2), A)
  const alias = await apply(root, first, bytes(2), B)
  assert.deepEqual(alias.applied, B)
  assert.equal(d.writes, 1)
  assert(alias.canUndo)
  assert.deepEqual((await undo(root, alias)).applied, A)
  assert.equal(d.writes, 1, 'a metadata-only undo must not rewrite the game')
  d.files.set(path, bytes(1))
  const reset = await inspect(root)
  assert.deepEqual(reset.last, A)
})

test('a failed post-write readback leaves the game untouched by recovery, and a pending operation', async () => {
  const d = new Directory(), root = d.root
  const ready = await acceptBase(root, await inspect(root))
  d.onCommit = key => { if (key === path) d.files.set(key, bytes(7)) }
  await assert.rejects(apply(root, ready, bytes(2), A))
  const blocked = await inspect(root)
  assert.equal(blocked.state, 'interrupted')
  assert(!blocked.canRecover)
  assert.equal(blocked.applied, null)
  await assert.rejects(recover(root, blocked))
  assert.equal(d.writes, 1)
  assert.deepEqual(d.files.get(path), bytes(7))
})

test('mismatched backup readback prevents opening a game writer', async () => {
  const d = new Directory(), root = d.root
  const ready = await acceptBase(root, await inspect(root))
  const first = await apply(root, ready, bytes(2), A)
  d.onCommit = key => { if (key === backup(first.currentHash)) d.files.set(key, bytes(7)) }
  await assert.rejects(apply(root, first, bytes(3), B))
  assert.equal(d.writes, 1)
  assert.deepEqual(d.files.get(path), bytes(2))
  assert.deepEqual((await inspect(root)).applied, A)
})

const uiPath = 'SysTextures/L2UI.utx'
const uiJournal = '_ProAtHome/targets.json'
const uiBackup = (hash: string) => '_ProAtHome/backups/targets/' + hash + '.bin'
const uiBytes = (n: number) => new Uint8Array(256).fill(n)

test('movement marker is lazy and cannot reuse a cooldown journal or authorization', async () => {
  const d = new Directory()
  const expected = 'SysTextures/GamekitEffectsTextures.utx'
  assert.equal(markerProfile.filename, 'GamekitEffectsTextures.utx')
  assert.equal(markerProfile.namespace, 'marker')
  assert.equal(markerProfile.journalVersion, 2)
  const unrelated = await apply(d.root, await inspect(d.root), bytes(2), A)
  const before = d.commits.length
  d.lookups.clear()
  await assert.rejects(marker.restore(d.root, unrelated), /папку/)
  assert.equal(d.lookups.size, 0)
  assert.equal(await marker.hasUnverifiedChanges(d.root), false)
  assert.equal(await marker.hasHistory(d.root), false)
  assert.deepEqual([...d.lookups], ['_ProAtHome', '_ProAtHome/marker.json'])
  await assert.rejects(marker.inspect(d.root), /GamekitEffectsTextures\.utx/)
  d.files.set(expected, bytes(4))
  assert.equal((await marker.inspect(d.root)).state, 'unknown')
  d.files.set('_ProAtHome/marker.json', d.files.get(journal)!)
  await assert.rejects(marker.hasUnverifiedChanges(d.root), /marker\.json/)
  assert(!d.lookups.has(path))
  assert.equal(d.commits.length, before)
})

test('bars cannot inspect a different resource, reuse its approval or accept its journal', async () => {
  const d = new Directory()
  const expected = 'SysTextures/L2UI_CT1.utx'
  assert.equal(barsProfile.filename, 'L2UI_CT1.utx')
  assert.equal(barsProfile.namespace, 'bars')
  const first = await apply(d.root, await inspect(d.root), bytes(2), A)
  const before = d.commits.length
  d.lookups.clear()
  await assert.rejects(bars.restore(d.root, first), /папку/)
  assert.equal(d.lookups.size, 0)
  await assert.rejects(bars.inspect(d.root), (e: unknown) =>
    errorText(e, 'en').includes(expected) && errorText(e, 'ru').includes(expected))
  d.files.set(expected, bytes(4))
  assert.equal((await bars.inspect(d.root)).state, 'unknown')
  const ownLog = '_ProAtHome/bars.json'
  assert.deepEqual([...d.lookups].sort(), ['SysTextures', expected, '_ProAtHome', ownLog].sort())
  d.files.set(ownLog, d.files.get(journal)!)
  await assert.rejects(bars.inspect(d.root), /bars\.json/)
  assert.equal(d.commits.length, before)
})

test('target inspection rejects a missing or oversized file before loading bytes or creating anything', async () => {
  const d = new Directory()
  await assert.rejects(targets.inspect(d.root), (e: unknown) =>
    errorText(e, 'en').includes('SysTextures/L2UI.utx') && errorText(e, 'ru').includes('SysTextures/L2UI.utx'))
  d.files.set(uiPath, bytes(4))
  d.oversized.add(uiPath)
  await assert.rejects(targets.inspect(d.root), (e: unknown) =>
    errorText(e, 'en').includes('File too large: L2UI.utx') && errorText(e, 'ru').includes('L2UI.utx'))
  assert.deepEqual([...d.lookups].sort(), ['SysTextures', uiPath, '_ProAtHome'].sort())
  assert.equal(d.commits.length, 0)
  assert(!d.folders.has('_ProAtHome'))
})

// Storage tracks observed bytes, not any one client release. The package readers
// separately verify format, textures and MIP chains before a build is offered.
for (const [file, ops] of [
  ['L2UI_SCRYDE.utx', community], ['ScrydeUI_S.utx', tabs], ['L2UI_CH3.utx', chat],
  ['L2UI_CT1.utx', bars], ['L2UI.utx', targets], ['patch.utx', vitality],
  ['GamekitEffectsTextures.utx', marker],
] as const) {
  test(file + ': a launcher update starts a new backup chain and invalidates old approvals', async () => {
    const d = new Directory()
    const key = 'SysTextures/' + file
    d.files.set(key, uiBytes(1))
    const first = await ops.apply(d.root, await ops.inspect(d.root), uiBytes(2), A)
    const update = new Uint8Array(384).fill(3)
    d.files.set(key, update)
    const count = d.commits.length
    await assert.rejects(ops.restore(d.root, first))
    const candidate = await ops.inspect(d.root)
    assert.equal(candidate.state, 'conflict')
    assert.deepEqual(candidate.base, update)
    assert(!candidate.canRestore && !candidate.canUndo)
    await assert.rejects(ops.apply(d.root, candidate, uiBytes(2), B), /Размер сборки/)
    assert.equal(d.commits.length, count)
    const applied = await ops.apply(d.root, candidate, new Uint8Array(384).fill(4), B)
    assert.equal(applied.baseHash, candidate.currentHash)
    await ops.restore(d.root, applied)
    assert.deepEqual(d.files.get(key), update)
  })
}

test('targets and cooldown have independent journals, confirmations and backup namespaces', async () => {
  const d = new Directory(), root = d.root
  d.files.set(uiPath, uiBytes(1))
  const cooldown = await acceptBase(root, await inspect(root))
  const first = await apply(root, cooldown, bytes(2), A)
  const log = d.files.get(journal)!
  const old = JSON.parse(new TextDecoder().decode(log))
  assert.equal(old.version, 1)
  assert.deepEqual(Object.keys(old), ['version', 'sha256', 'history', 'pending'])
  d.lookups.clear()
  const candidate = await targets.inspect(root)
  assert.equal(candidate.state, 'unknown')
  await assert.rejects(targets.acceptBase(root, first), /папку/)
  await assert.rejects(acceptBase(root, candidate), /папку/)
  const base = await targets.acceptBase(root, candidate)
  assert.deepEqual(d.files.get(uiBackup(base.baseHash)), d.files.get(uiPath))
  assert(!d.files.has(backup(base.baseHash)))
  const before = d.commits.length
  await assert.rejects(targets.apply(root, base, bytes(3), A))
  assert.equal(d.commits.length, before)
  const installed = await targets.apply(root, base, uiBytes(2), B)
  assert.equal(installed.state, 'applied')
  assert.equal(d.files.get(uiPath)?.[0], 2)
  assert.deepEqual(installed.applied, B)
  assert.equal(d.files.get(journal), log)
  assert(!d.lookups.has(path) && !d.lookups.has(journal))
  const activeLog = d.files.get(uiJournal)!
  const bound = JSON.parse(new TextDecoder().decode(activeLog))
  assert.equal(bound.version, 2)
  assert.equal(bound.file, 'L2UI.utx')
  bound.file = 'L2_SkillTime.utx'
  d.files.set(uiJournal, new TextEncoder().encode(JSON.stringify(bound)))
  await assert.rejects(targets.inspect(root), /targets\.json/)
  d.files.set(uiJournal, log)
  await assert.rejects(targets.inspect(root), /targets\.json/)
  d.files.set(uiJournal, activeLog)
  d.lookups.clear()
  const reverted = await undo(root, first)
  assert.equal(reverted.state, 'base')
  assert(!d.lookups.has(uiPath) && !d.lookups.has(uiJournal))
  assert.equal(d.files.get(uiJournal), activeLog)
  assert.equal(d.files.get(uiPath)?.[0], 2)
  const savedBase = d.files.get(uiBackup(base.baseHash))!
  d.files.set(uiBackup(base.baseHash), bytes(1))
  await assert.rejects(targets.restore(root, installed), /Резервная копия/)
  assert.equal(d.commits.filter(k => k === uiPath).length, 1)
  d.files.set(uiBackup(base.baseHash), savedBase)
  const reset = await targets.restore(root, installed)
  assert.equal(reset.currentHash, base.currentHash)
  assert.equal(d.files.get(uiPath)?.[0], 1)
  assert.deepEqual(d.files.get(path), bytes(1))
})

test('interrupted L2UI close can be confirmed and undone without a cooldown package or duplicate write', async () => {
  const d = new Directory(), root = d.root
  d.files.delete(path)
  d.files.set(uiPath, uiBytes(1))
  const base = await targets.inspect(root)
  d.onCommit = key => { if (key === uiPath) throw new Error('simulated interruption') }
  await assert.rejects(targets.apply(root, base, uiBytes(2), B), /interruption/)
  delete d.onCommit
  const pending = await targets.inspect(root)
  assert.equal(pending.state, 'interrupted')
  assert(pending.canRecover)
  const saved = await targets.recover(root, pending)
  assert.deepEqual(saved.applied, B)
  assert.equal(d.commits.filter(k => k === uiPath).length, 1)
  const restored = await targets.undo(root, saved)
  assert.equal(restored.currentHash, base.currentHash)
  assert.equal(d.commits.filter(k => k === uiPath).length, 2)
  assert(!d.lookups.has(path) && !d.lookups.has(journal))
})

test('unexpected L2UI replacement is never overwritten or archived in the cooldown namespace', async () => {
  const d = new Directory(), root = d.root
  d.files.set(uiPath, uiBytes(1))
  const base = await targets.acceptBase(root, await targets.inspect(root))
  d.onCommit = key => { if (key === uiPath) d.files.set(key, uiBytes(3)) }
  await assert.rejects(targets.apply(root, base, uiBytes(2), B))
  const pending = await targets.inspect(root)
  assert.equal(pending.state, 'interrupted')
  assert(!pending.canRecover)
  await assert.rejects(targets.recover(root, pending))
  const log = d.files.get(uiJournal)
  const conflict = await targets.archiveInterrupted(root, pending)
  assert.equal(conflict.state, 'conflict')
  assert.deepEqual(d.files.get('_ProAtHome/interruptions/targets/' + pending.revision + '.json'), log)
  assert.equal(d.files.get(uiPath)?.[0], 3)
  assert.equal(d.commits.filter(k => k === uiPath).length, 1)
  assert(!d.lookups.has(path) && !d.lookups.has(journal))
})
