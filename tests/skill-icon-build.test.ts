import assert from 'node:assert/strict'
import test from 'node:test'
import { skillDatabase } from '../src/skills/index.ts'
import { buildSkillSet } from '../src/skill-set/build.ts'

const db = skillDatabase('scryde')
const image = { width:32, height:32, rgba:new Uint8Array(4096) }
const rules = { skills:[{id:1086,select:{kind:'all'},image}], talents:[] } as const

test('outputs cannot be used as a new baseline; an existing package is not silently claimed', async () => {
  await assert.rejects(buildSkillSet(db,new Map([['proathome_icons.UTX',new Uint8Array()]]),rules),/occupied/i)
  await assert.rejects(buildSkillSet(db,new Map(),rules),/skillgrp.dat/)
  await assert.rejects(buildSkillSet(db,new Map([['skillgrp.dat',new Uint8Array()]]),rules),/skillname/)
})

test('no change needs no input and a talent-only build does not request DAT files', async () => {
  const clean = await buildSkillSet(db,new Map(),{skills:[],talents:[]})
  assert.equal(clean.files.size,0)
  const art = {width:64,height:64,rgba:new Uint8Array(16384)}
  await assert.rejects(buildSkillSet(db,new Map(),{skills:[],talents:[{cardId:57,image:art}]}),/ScrydeIcon/)
})
