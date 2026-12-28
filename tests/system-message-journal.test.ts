import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, inspect, systemMessageDeployments } from '../src/deploy/index.ts'
import { Directory } from './deploy-directory.ts'

const ruPath = 'Scryde/systemmsg-ru.dat'
const enPath = 'Scryde/systemmsg-e.dat'
const ruLog = '_ProAtHome/systemmsg-ru.json'
const enLog = '_ProAtHome/systemmsg-e.json'
const { ru, en } = systemMessageDeployments
const original = Uint8Array.of(1, 2, 3)
const larger = Uint8Array.of(5, 6, 7, 8)
const smaller = Uint8Array.of(9, 0)
const first = { systemMessages: { preset: 'moon' } }
const second = { systemMessages: { preset: 'pve' } }

function client() {
  const d = new Directory()
  d.folders.add('Scryde')
  d.files.set(ruPath, original)
  return d
}

test('SystemMsg reads only the selected locale, never creates a missing DAT, and permits encoded size changes', async () => {
  const d = client()
  const ready = await ru.inspect(d.root)
  await assert.rejects(ru.apply(d.root, ready, new Uint8Array(), first))
  await assert.rejects(ru.apply(d.root, ready, larger, { systemMessages: 'x'.repeat(65536) }))
  assert.equal(d.commits.length, 0)
  const active = await ru.apply(d.root, ready, larger, first)
  const backup = '_ProAtHome/backups/systemmsg-ru/' + ready.currentHash + '.bin'
  assert.deepEqual(d.commits, [backup, ruLog, ruPath, ruLog])
  assert.deepEqual(d.files.get(backup), original)
  assert.equal((await ru.apply(d.root, active, larger, first)).revision, active.revision)
  assert.equal(d.commits.length, 4)
  const changed = await ru.apply(d.root, active, smaller, second)
  const previous = await ru.undo(d.root, changed)
  assert.deepEqual(previous.current, larger)
  assert.deepEqual(previous.applied, first)
  assert.deepEqual((await ru.restore(d.root, previous)).current, original)
  assert.deepEqual([...d.lookups].filter(path => !path.startsWith('_ProAtHome')), ['Scryde', ruPath])
  await assert.rejects(en.inspect(d.root), /Scryde\/systemmsg-e\.dat/)
  assert(!d.files.has(enPath))
  // DAT resizing must not relax the fixed-size UTX patch contract.
  await assert.rejects(apply(d.root, await inspect(d.root), larger, { name: 'Test' }))
  assert.equal(d.writes, 0)
})

test('SystemMsg confirmations, journals and backup directories are bound to language even for equal source hashes', async () => {
  const d = client()
  d.files.set(enPath, original)
  const source = await en.inspect(d.root)
  await assert.rejects(ru.apply(d.root, source, larger, first))
  const english = await en.apply(d.root, source, smaller, second)
  const russian = await ru.apply(d.root, await ru.inspect(d.root), larger, first)
  for (const language of ['ru', 'e']) {
    assert.deepEqual(d.files.get('_ProAtHome/backups/systemmsg-' + language + '/' + source.currentHash + '.bin'), original)
  }
  await en.restore(d.root, english)
  assert.deepEqual(d.files.get(ruPath), larger)
  assert.deepEqual(d.files.get(enPath), original)
  d.files.set(ruLog, d.files.get(enLog)!)
  await assert.rejects(ru.restore(d.root, russian))
  assert.deepEqual(d.files.get(ruPath), larger)
})

test('SystemMsg rejects a stale read, detects replacement during write and never overwrites an unknown result', async () => {
  const d = client()
  const ready = await ru.inspect(d.root)
  d.files.set(ruPath, smaller)
  await assert.rejects(ru.apply(d.root, ready, larger, first))
  assert.equal(d.commits.length, 0)

  const current = await ru.inspect(d.root)
  d.onWrite = path => { if (path === ruPath) d.files.set(path, original) }
  await assert.rejects(ru.apply(d.root, current, larger, first))
  const ambiguous = await ru.inspect(d.root)
  assert.equal(ambiguous.state, 'interrupted')
  assert.equal(ambiguous.canRecover, false)
  await assert.rejects(ru.recover(d.root, ambiguous))
  assert.deepEqual(d.files.get(ruPath), original)
  assert(!d.commits.includes(ruPath))
})

test('SystemMsg recovers a successful close after an interruption without writing twice', async () => {
  const d = client()
  d.onCommit = path => { if (path === ruPath) throw new Error('interrupted') }
  await assert.rejects(ru.apply(d.root, await ru.inspect(d.root), smaller, first), /interrupted/)
  delete d.onCommit
  const pending = await ru.inspect(d.root)
  assert(pending.canRecover)
  const confirmed = await ru.recover(d.root, pending)
  assert.deepEqual(confirmed.applied, first)
  assert.deepEqual(d.commits.filter(path => path === ruPath), [ruPath])
  assert.deepEqual((await ru.restore(d.root, confirmed)).current, original)
})

test('a verified external edit becomes the new base without losing the exact pre-write version', async () => {
  const d = client()
  await ru.apply(d.root, await ru.inspect(d.root), larger, first)
  const external = Uint8Array.of(10,11,12)
  const clean = Uint8Array.of(10,11)
  d.files.set(ruPath,external)
  const conflict = await ru.inspect(d.root)
  const applied = await ru.applyRebased(d.root, conflict, clean, smaller, second)
  assert.deepEqual(applied.base,clean)
  const before = await ru.undo(d.root, applied)
  assert.deepEqual(before.current,external)
  assert.deepEqual((await ru.restore(d.root, before)).current,clean)
  await assert.rejects(ru.applyRebased(d.root, conflict, clean, smaller, second))
})
