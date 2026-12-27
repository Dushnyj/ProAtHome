import test from 'node:test'
import assert from 'node:assert/strict'
import { skillIconDefaults } from '../src/skill-icons/settings.ts'
import { datFile, packageFile, talentFile } from '../src/skill-icons/names.ts'
import { commitIconUpdate, inspectIconUpdate, paths, recoverIconUpdate, stageIconUpdate, startIconUpdate }
  from '../src/skill-icons/transaction.ts'
import { iconPaths, nextIconAction, noIcons, skillEdits } from '../tools/studio/icon-deploy.ts'
import { TestIconStore } from './skill-icon-store.ts'

const b = (n: number) => Uint8Array.of(n)
const set = { skillIconsEnabled:true, skillIcons:{
  skills:[{id:1,field:'icon',levels:[1,3],image:'image',allowShared:false}], talents:[],
} } as const
const outputs = () => new Map([[datFile,b(2)],[packageFile,b(3)]])

test('active channels are combined before comparing, confirming paths or restoring', async () => {
  const both = {...set,triggersEnabled:true,triggers:[{id:1086,levels:[1,2]}]}
  const only = {...both,skillIconsEnabled:false}
  const off = {...only,triggersEnabled:false}
  assert.deepEqual(iconPaths(noIcons,skillEdits(only)),[paths.dat])
  assert.deepEqual(iconPaths(noIcons,skillEdits(off)),[])
  assert.equal(nextIconAction(noIcons,only),'apply')
  assert.equal(nextIconAction(noIcons,only,skillEdits(both)),'apply')
  assert.equal(nextIconAction(noIcons,both,skillEdits(only)),'apply')
  assert.equal(nextIconAction(noIcons,only,skillEdits(only)),null)
  assert.equal(nextIconAction(noIcons,{...only,triggers:[{id:1086,levels:[2]}]},skillEdits(only)),'apply')
  const store = new TestIconStore()
  store.files.set(paths.dat,b(1))
  const snap = await startIconUpdate(store,true,false,false)
  await commitIconUpdate(store,snap,new Map([[datFile,b(2)]]))
  const log = await inspectIconUpdate(store)
  assert.deepEqual(iconPaths(log),[paths.dat])
  assert.deepEqual(iconPaths(log,skillEdits(both)),[paths.dat,paths.pack])
  assert.equal(nextIconAction(log,off,skillEdits(only)),'restore')
  const mixed = await startIconUpdate(store,true,false)
  await (await stageIconUpdate(store,mixed,outputs(),true))()
  const next = await inspectIconUpdate(store)
  assert.equal(next.triggers,true)
  assert.deepEqual(iconPaths(next,skillEdits(only)),[paths.dat,paths.pack])
})

test('journal-only discovery and set changes include omitted channels, never conflate levels or consent', async () => {
  const store = new TestIconStore()
  assert.deepEqual(await inspectIconUpdate(store), noIcons)
  assert.equal(nextIconAction(noIcons,set),'apply')
  assert.equal(nextIconAction(noIcons,{...set, skillIconsEnabled:false}),null)
  store.files.set(paths.dat,b(1))
  store.files.set(paths.talents,b(7))
  const snap = await startIconUpdate(store,true,true)
  const files = outputs()
  files.set(talentFile,b(8))
  await commitIconUpdate(store,snap,files)
  const reads:string[] = []
  const active = await inspectIconUpdate({ read(path) { reads.push(path); return store.read(path) } })
  assert.deepEqual(reads,[paths.log])
  assert.equal(active.state,'installed')
  assert.deepEqual(iconPaths(active,set.skillIcons),[paths.dat,paths.pack,paths.talents])
  assert.deepEqual(iconPaths(noIcons,set.skillIcons),[paths.dat,paths.pack])
  assert.equal(nextIconAction(active,set),'apply')
  assert.equal(nextIconAction(active,set,{...set.skillIcons, talents:[{cardId:0,image:'old',allowShared:false}]}),'apply')
  assert.equal(nextIconAction(active,set,structuredClone(set.skillIcons)),null)
  for (const edit of [{levels:[1]}, {field:'icon_panel' as const}, {image:'new'}, {allowShared:true}]) {
    const changed = { skills:[{...set.skillIcons.skills[0],...edit}], talents:[] }
    assert.equal(nextIconAction(active,set,changed),'apply')
  }
  assert.equal(nextIconAction(active,{...set, skillIconsEnabled:false}),'restore')
  assert.equal(nextIconAction(active,{...set, skillIcons:skillIconDefaults}),'restore')
  assert.equal(nextIconAction({...active,state:'pending'},set),'recover')
  assert.equal(nextIconAction({...noIcons,state:'error',revision:null,dat:false,talents:false},set),null)
})

test('another mod can veto an icon batch before publishing; the approved revision is checked again', async () => {
  const store = new TestIconStore()
  store.files.set(paths.dat,b(1))
  const snap = await startIconUpdate(store,true,false)
  const commit = await stageIconUpdate(store,snap,outputs())
  assert.deepEqual(await inspectIconUpdate(store), noIcons)
  assert.deepEqual(store.files.get(paths.dat),b(1))
  assert(!store.files.has(paths.pack))
  assert(store.writes.every(path => path.startsWith('_ProAtHome/skill-icons/')))
  store.files.set(paths.dat,b(4))
  await assert.rejects(commit,/changed/i)
  assert.deepEqual(store.files.get(paths.dat),b(4))
  assert(!store.files.has(paths.pack))
  assert.deepEqual(await inspectIconUpdate(store),noIcons)

  const replacement = await stageIconUpdate(store,await startIconUpdate(store,true,false),outputs())
  store.files.set(paths.log,b(99))
  await assert.rejects(replacement,/changed/i)
  assert.deepEqual(store.files.get(paths.dat),b(4))
  assert(!store.files.has(paths.pack))
})

test('reject a corrupt backup or a mutated output between preparation and commit', async () => {
  for (const corruptBackup of [true,false]) {
    const store = new TestIconStore()
    store.files.set(paths.dat,b(1))
    const files = outputs()
    const commit = await stageIconUpdate(store,await startIconUpdate(store,true,false),files)
    if (corruptBackup) store.files.set(store.writes[0]!, b(9))
    else files.get(datFile)!.fill(9)
    await assert.rejects(commit,/changed|staged/i)
    assert.deepEqual(store.files.get(paths.dat),b(1))
    assert(!store.files.has(paths.pack))
    assert(!store.files.has(paths.log))
  }
})

test('interrupted update reveals both channels; a stale recovery confirmation cannot undo a new revision', async () => {
  const store = new TestIconStore()
  store.files.set(paths.dat,b(1))
  store.files.set(paths.talents,b(7))
  const files = outputs()
  files.set(talentFile,b(8))
  const commit = await stageIconUpdate(store,await startIconUpdate(store,true,true),files)
  store.onWrite = file => {
    if (file === paths.dat || (file === paths.pack && store.files.has(paths.pack))) throw new Error('interrupted')
  }
  await assert.rejects(commit,/pending/i)
  delete store.onWrite
  const pending = await inspectIconUpdate(store)
  assert.equal(pending.state,'pending')
  assert.deepEqual(iconPaths(pending),[paths.dat,paths.pack,paths.talents])
  await assert.rejects(recoverIconUpdate(store,null),/stale/i)
  assert.equal((await inspectIconUpdate(store)).state,'pending')
  assert(await recoverIconUpdate(store,pending.revision))
  assert.equal((await inspectIconUpdate(store)).state,'none')
  assert.deepEqual(store.files.get(paths.dat),b(1))
  assert.deepEqual(store.files.get(paths.talents),b(7))
  assert(!store.files.has(paths.pack))
})
