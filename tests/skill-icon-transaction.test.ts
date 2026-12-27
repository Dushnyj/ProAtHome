import test from 'node:test'
import assert from 'node:assert/strict'
import { TestIconStore } from './skill-icon-store.ts'
import { startIconUpdate, commitIconUpdate, recoverIconUpdate, paths } from '../src/skill-icons/transaction.ts'
import { datFile, talentFile } from '../src/skill-icons/names.ts'
import { packageFile } from '../src/skill-icons/package.ts'

const b = (n: number) => Uint8Array.of(n)
function fixture() {
  const store = new TestIconStore()
  store.files.set(paths.dat,b(10))
  store.files.set(paths.talents,b(20))
  return store
}
function files(n: number) {
  return new Map([[datFile,b(n)],[talentFile,b(n+1)],[packageFile,b(n+2)]])
}
const run = async (s: TestIconStore, f: Map<string,Uint8Array>) =>
  commitIconUpdate(s,await startIconUpdate(s,f.has(datFile),f.has(talentFile)),f)

test('apply a whole set, skip identical outputs, use original inputs, remove dropped outputs and restore', async () => {
  const s = fixture()
  assert.deepEqual(await run(s,files(30)),[paths.pack,paths.talents,paths.dat])
  assert.equal(s.files.has(paths.pack),true)
  const n = s.writes.length
  assert.deepEqual(await run(s,files(30)),[])
  assert.equal(s.writes.length,n)
  const snap = await startIconUpdate(s,true,true)
  assert.deepEqual(snap.originals.get(datFile),b(10))
  assert.deepEqual(snap.originals.get(talentFile),b(20))
  await commitIconUpdate(s,snap,files(50))
  assert.deepEqual(s.files.get(paths.pack),b(52))
  assert.deepEqual(await run(s,new Map([[talentFile,b(51)]])),[paths.dat,paths.pack])
  assert.deepEqual(s.files.get(paths.dat),b(10))
  assert.equal(s.files.has(paths.pack),false)
  assert.deepEqual(await run(s,new Map()),[paths.talents])
  assert.deepEqual(s.files.get(paths.talents),b(20))
  assert.deepEqual(await run(s,new Map()),[])
})

test('interruption during multi-file write rolls back, even a close that committed before reporting failure', async () => {
  for (const fail of [paths.pack,paths.talents,paths.dat]) {
    const s = fixture()
    s.onCommit = path => {
      if (path === fail) { delete s.onCommit; throw new Error('lost acknowledgement') }
    }
    await assert.rejects(run(s,files(30)),/lost acknowledgement/)
    assert.equal(s.files.has(paths.pack),false)
    assert.deepEqual(s.files.get(paths.dat),b(10))
    assert.deepEqual(s.files.get(paths.talents),b(20))
  }
})

test('a later session can recover a pending update to the exact previous set before restoring the original', async () => {
  const s = fixture()
  await run(s,files(30))
  s.onWrite = path => { if (path === paths.dat || (path === paths.pack && s.files.get(path)?.[0] === 52))
    throw new Error('interrupted') }
  await assert.rejects(run(s,files(50)))
  delete s.onWrite
  await assert.rejects(startIconUpdate(s,true,true), /pending/i)
  assert.equal(await recoverIconUpdate(s),true)
  assert.equal(await recoverIconUpdate(s),false)
  for (const [file,n] of [[paths.dat,30],[paths.talents,31],[paths.pack,32]] as const)
    assert.deepEqual(s.files.get(file),b(n))
  await run(s,new Map())
  assert.deepEqual(s.files.get(paths.dat),b(10))
  assert(!s.files.has(paths.pack))
})

test('never claim an unknown package, overwrite an update or trust damaged state or backups', async () => {
  const s = fixture()
  s.files.set(paths.pack,b(42))
  await assert.rejects(run(s,files(30)), /occupied/i)
  assert.equal(s.writes.length,0)
  s.files.delete(paths.pack)
  const stale = await startIconUpdate(s,true,true)
  s.files.set(paths.dat,b(15))
  await assert.rejects(commitIconUpdate(s,stale,files(30)))
  assert(!s.files.has(paths.pack))
  await run(s,files(30))
  const n = s.writes.length
  s.files.set(paths.pack,b(40))
  await assert.rejects(run(s,new Map()))
  assert.deepEqual(s.files.get(paths.pack),b(40))
  s.files.set(paths.pack,b(32))
  for (const name of s.files.keys()) if (name.endsWith('.bin')) s.files.set(name,b(99))
  await assert.rejects(run(s,new Map()))
  assert.equal(s.writes.length,n)
  s.files.set(paths.log,new TextEncoder().encode('{"version":1,"active":{"dat":{"base":"../bad"}}}'))
  await assert.rejects(run(s,new Map()))
  assert.equal(s.writes.length,n)
})

test('launcher returning exact originals or deleting our package can be repaired, but unknown builds stop', async () => {
  const s = fixture()
  await run(s,files(30))
  s.files.set(paths.dat,b(10))
  s.files.set(paths.talents,b(20))
  assert.deepEqual(await run(s,files(30)),[paths.talents,paths.dat])
  s.files.delete(paths.pack)
  assert.deepEqual(await run(s,files(30)),[paths.pack])
  s.files.set(paths.dat,b(10))
  s.files.delete(paths.pack)
  s.files.set(paths.talents,b(20))
  assert.deepEqual(await run(s,new Map()),[])
  s.files.set(paths.dat,b(11))
  await run(s,files(50))
  s.files.set(paths.dat,b(13))
  await assert.rejects(run(s,files(30)))
  assert.deepEqual(s.files.get(paths.dat),b(13))
  s.files.set(paths.dat,b(50))
  await run(s,new Map())
  assert.deepEqual(s.files.get(paths.dat),b(11))
})

test('if journal close loses its acknowledgement, confirm exact durable bytes instead of writing twice', async () => {
  const s = fixture()
  s.onCommit = path => { if (path === paths.log) throw new Error('lost acknowledgement') }
  assert.deepEqual(await run(s,files(30)),[paths.pack,paths.talents,paths.dat])
  assert.equal(s.writes.filter(p => p === paths.log).length,2)
  assert.equal(await recoverIconUpdate(s),false)
})
