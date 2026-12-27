import test from 'node:test'
import assert from 'node:assert/strict'
import { TestIconStore } from './skill-icon-store.ts'
import { datFile, packageFile, talentFile } from '../src/skill-icons/names.ts'
import { startIconUpdate, stageIconUpdate, commitIconUpdate, recoverIconUpdate, iconPreviewBase,
  inspectIconUpdate, paths, hash } from '../src/skill-icons/transaction.ts'

const bytes = (n:number) => Uint8Array.of(n)
function client() {
  const store = new TestIconStore()
  store.files.set(paths.dat,bytes(1))
  store.files.set(paths.talents,bytes(2))
  return store
}
const triggers = () => new Map([[datFile,bytes(3)]])
const combined = () => new Map([[datFile,bytes(4)],[packageFile,bytes(5)]])
const update = async (store:TestIconStore, files:Map<string,Uint8Array>) =>
  commitIconUpdate(store,await startIconUpdate(store,files.has(datFile),files.has(talentFile),files.has(packageFile)),files)

test('DAT-only requires explicit intent; the icon contract still requires its package', async () => {
  const store = client()
  await assert.rejects(commitIconUpdate(store,await startIconUpdate(store,true,false),triggers()),/Incomplete/)
  await assert.rejects(commitIconUpdate(store,await startIconUpdate(store,true,false,false),combined()),/Incomplete/)
  await assert.rejects(commitIconUpdate(store,await startIconUpdate(store,true,false,false),new Map()),/Incomplete/)
  await assert.rejects(commitIconUpdate(store,await startIconUpdate(store,true,false),new Map()),/Incomplete/)
  await assert.rejects(startIconUpdate(store,false,false,true),/package/i)
  assert.deepEqual(store.writes,[])
  assert.deepEqual(await update(store,triggers()),[paths.dat])
  // A restore also snapshots the DAT. Its backup is not consent to publish
  // a bare DAT through an old three-argument call.
  await assert.rejects(commitIconUpdate(store,await startIconUpdate(store,false,false),triggers()),/Incomplete/)
  assert.deepEqual(await (await iconPreviewBase(store))('dat',bytes(3)),bytes(1))
  assert.equal((await inspectIconUpdate(store)).state,'installed')
  const n = store.writes.length
  assert.deepEqual(await update(store,triggers()),[])
  assert.equal(store.writes.length,n)
  assert.deepEqual(await update(store,new Map()),[paths.dat])
  assert.deepEqual(store.files.get(paths.dat),bytes(1))
})

test('DAT-only can coexist with an unrelated package without reading, claiming or removing it', async () => {
  const store = client()
  store.files.set(paths.pack,bytes(10))
  const read = store.read.bind(store)
  let touched = 0
  store.read = path => { if (path === paths.pack) touched++; return read(path) }
  await update(store,triggers())
  store.files.set(paths.pack,bytes(11))
  const plusTalent = triggers().set(talentFile,bytes(6))
  assert.deepEqual(await update(store,plusTalent),[paths.talents])
  assert.equal(touched,0)
  await assert.rejects(update(store,combined()),/occupied/i)
  assert.deepEqual(await update(store,new Map()),[paths.talents,paths.dat])
  assert.equal(touched,1)
  assert.deepEqual(store.files.get(paths.pack),bytes(11))
  assert(!store.writes.includes(paths.pack))
  assert.deepEqual(store.files.get(paths.talents),bytes(2))
})

test('shared DAT installs its UTX before adding links and removes it after removing links', async () => {
  const store = client()
  await update(store,triggers())
  assert.deepEqual(await update(store,combined()),[paths.pack,paths.dat])
  const snap = await startIconUpdate(store,true,false,false)
  assert.deepEqual(snap.originals.get(datFile),bytes(1))
  assert.deepEqual(await commitIconUpdate(store,snap,triggers()),[paths.dat,paths.pack])
  assert(!store.files.has(paths.pack))
  store.files.set(paths.dat,bytes(1))
  assert.deepEqual(await update(store,triggers()),[paths.dat])
  store.files.set(paths.dat,bytes(10))
  await assert.rejects(update(store,triggers()),/External file/)
})

test('a late foreign package is never adopted during a DAT-only to mixed update', async () => {
  const store = client()
  await update(store,triggers())
  const commit = await stageIconUpdate(store,await startIconUpdate(store,true,false),combined())
  store.files.set(paths.pack,bytes(90))
  await assert.rejects(commit,/changed/i)
  assert.deepEqual(store.files.get(paths.dat),bytes(3))
  assert.deepEqual(store.files.get(paths.pack),bytes(90))
})

test('loss of acknowledgement and delayed recovery respect references in both directions', async () => {
  for (const add of [true,false]) for (const delayed of [true,false]) {
    const store = client()
    await update(store,add ? triggers() : combined())
    store.onCommit = path => {
      if (path !== paths.dat && path !== paths.pack) return
      if (path !== (add ? paths.dat : paths.pack)) return
      delete store.onCommit
      if (delayed) store.onWrite = () => { throw new Error('offline') }
      throw new Error('close failed')
    }
    const begin = store.writes.length
    await assert.rejects(update(store,add ? combined() : triggers()),delayed ? /recovery/i : /close failed/)
    delete store.onWrite
    assert.equal(await recoverIconUpdate(store),delayed)
    const order = store.writes.slice(begin).filter(x=>x === paths.dat || x === paths.pack)
    assert.deepEqual(order,add ? [paths.pack,paths.dat,paths.dat,paths.pack] : [paths.dat,paths.pack,paths.pack,paths.dat])
    assert.deepEqual(store.files.get(paths.dat),bytes(add ? 3 : 4))
    assert.deepEqual(store.files.get(paths.pack),add ? undefined : bytes(5))
  }
})

test('a launcher removal leaves a legacy icon transaction distinct from an independent DAT', async () => {
  const store = client()
  await update(store,combined())
  const original = JSON.parse(new TextDecoder().decode(store.files.get(paths.log)!))
  assert.equal(original.version,1)
  assert.deepEqual(original.active.dat,{base:await hash(bytes(1)),current:await hash(bytes(4)),pack:await hash(bytes(5))})
  store.files.delete(paths.pack)
  store.onWrite = path => { if (path === paths.dat) throw new Error('shutdown') }
  await assert.rejects(update(store,triggers()),/shutdown/)
  delete store.onWrite
  store.files.set(paths.pack,bytes(99))
  await assert.rejects(update(store,new Map()),/External package/)
  store.files.delete(paths.pack)
  assert.deepEqual(await update(store,triggers()),[paths.dat])
  assert.deepEqual(await update(store,new Map()),[paths.dat])
  assert.deepEqual(store.files.get(paths.dat),bytes(1))
})

test('release a missing v1 package even when the new DAT matches the current bytes', async () => {
  const store = client()
  await update(store,combined())
  const journal = JSON.parse(new TextDecoder().decode(store.files.get(paths.log)!))
  journal.active.dat.pack = null
  store.files.set(paths.log,new TextEncoder().encode(JSON.stringify(journal)))
  store.files.delete(paths.pack)
  assert.deepEqual(await update(store,new Map([[datFile,bytes(4)]])),[])
  store.files.set(paths.pack,bytes(12))
  assert.deepEqual(await update(store,new Map()),[paths.dat])
  assert.deepEqual(store.files.get(paths.pack),bytes(12))
})

test('reject an ambiguous package owner instead of silently abandoning an owned package', async () => {
  const store = client()
  await update(store,combined())
  const journal = JSON.parse(new TextDecoder().decode(store.files.get(paths.log)!))
  journal.active.dat.datOnly = true
  store.files.set(paths.log,new TextEncoder().encode(JSON.stringify(journal)))
  await assert.rejects(update(store,triggers()),/Invalid icon journal/)
  assert.deepEqual(store.files.get(paths.dat),bytes(4))
  assert.deepEqual(store.files.get(paths.pack),bytes(5))
})
