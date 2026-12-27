import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorkspace } from 'datelier/sdk'
import { skillInputs } from '../../tools/skill-inputs.ts'
import { readSkills, skillDatabase } from '../../src/skills/index.ts'
import { triggerCatalogue } from '../../src/triggers/index.ts'
import { writeSkillGroup, type SkillGroupChange } from '../../src/skills/skillgrp.ts'
import { buildSkillSet, installSkillSet, restoreSkillSet } from '../../src/skill-set/index.ts'
import { paths } from '../../src/skill-icons/transaction.ts'
import { datFile, labels } from '../../src/skill-icons/names.ts'
import { TestIconStore } from '../skill-icon-store.ts'

const db = skillDatabase('scryde-x-2027')

async function checkDiff(original: Uint8Array, output: Uint8Array, expected: readonly SkillGroupChange[]) {
  const path = 'built/' + datFile
  const sdk = createWorkspace([{path:datFile,bytes:original},{path,bytes:output}])
  const diff = await sdk.compare(datFile,path)
  const actual = diff.flatMap(({ before,after,fields }) => fields.map(field => ({
    id:before!.skill_id, level:before!.skill_level, field, before:before![field], after:after![field],
  })))
  const key = (c: { id:unknown; level:unknown; field:string }) => [c.id,c.level,c.field].join(':')
  assert.deepEqual(new Map(actual.map(c=>[key(c),c])),new Map(expected.map(c=>[key(c),c])))
  assert.equal(actual.length,expected.length)
}

test('Scryde: same ID and ranks, both mods → triggers → both → icons → original', async () => {
  const input = skillInputs()
  const originals = await input.load([datFile,...labels],'Scryde')
  const original = new Uint8Array(originals.get(datFile)!)
  const store = new TestIconStore()
  for (const [file,bytes] of originals) store.files.set('Scryde/' + file,bytes)
  const image = {width:32,height:32,rgba:new Uint8Array(4096).fill(255)}
  const skills = [{ id:1086,select:{kind:'levels',levels:[1,101]},image }] as const
  const triggers = [{id:1086}]
  const apply = (icons:boolean, status:boolean) => installSkillSet(store,db,{
    skills:icons ? skills : [],talents:[],triggers:status ? triggers : [],
  })
  const dat = () => store.files.get(paths.dat)!
  const both = await apply(true,true)
  const combined = dat()
  assert.deepEqual(both.written,[paths.pack,paths.dat])
  assert.equal(both.datChanges.length,2)
  assert.equal(both.triggerChanges.length,62)
  assert.deepEqual(both.triggerImpacts[0]?.ordinary,[1,2])
  assert.deepEqual(both.triggerImpacts[0]?.enchanted[30],{level:201,base:2,route:2})
  assert.equal(both.textureCount,1)
  await checkDiff(original,combined,[...both.datChanges,...both.triggerChanges])
  const onlyTriggers = await apply(false,true)
  assert.deepEqual(onlyTriggers.written,[paths.dat,paths.pack])
  assert(!store.files.has(paths.pack))
  assert.deepEqual(onlyTriggers.triggerChanges,both.triggerChanges)
  await checkDiff(original,dat(),both.triggerChanges)
  await apply(true,true)
  assert.deepEqual(dat(),combined)
  const onlyIcons = await apply(true,false)
  assert.deepEqual(onlyIcons.written,[paths.dat])
  assert.deepEqual(onlyIcons.datChanges,both.datChanges)
  assert(store.files.has(paths.pack))
  await checkDiff(original,dat(),both.datChanges)
  await restoreSkillSet(store)
  assert(!store.files.has(paths.pack))
  assert.deepEqual(dat(),original)
  assert.deepEqual(new Uint8Array(originals.get(datFile)!),original)
  await input.verify()
})

test('Scryde: the full eligible catalogue fits one DAT build without any UTX', async () => {
  const input = skillInputs()
  const originals = await input.load([datFile,...labels],'Scryde')
  const entries = triggerCatalogue(db,await readSkills(originals)).filter(e=>e.category==='buff')
  const triggers = entries.map(({id})=>({id,allowShared:true}))
  const result = await buildSkillSet(db,originals,{skills:[],talents:[],triggers})
  assert.deepEqual([...result.files.keys()],[datFile])
  assert.equal(result.textureCount,0)
  assert.equal(result.datChanges.length,0)
  assert.equal(result.triggerImpacts.length,281)
  assert.equal(result.triggerChanges.length,8863)
  await checkDiff(originals.get(datFile)!,result.files.get(datFile)!,result.triggerChanges)
  await input.verify()
})

test('Scryde: stale is_magic fails the entire operation, including an otherwise valid icon', async () => {
  const input = skillInputs()
  const original = (await input.load([datFile],'Scryde')).get(datFile)!
  await assert.rejects(writeSkillGroup(original,[
    {id:1086,level:101,field:'icon',before:'icon.skill1086',after:'ProAtHome_Icons.Haste'},
    {id:1086,level:101,field:'is_magic',before:0,after:4},
  ]),/Stale.*1086:101:is_magic/)
  await input.verify()
})
