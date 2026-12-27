import test from 'node:test'
import assert from 'node:assert/strict'
import { skillDatabase, type ClientSkill } from '../src/skills/index.ts'
import { planTriggers, type TriggerTarget } from '../src/triggers/plan.ts'
import { writeSkillGroup, type DatTriggerChange } from '../src/skills/skillgrp.ts'
import { writeSkillIcons, type DatIconChange } from '../src/skill-icons/dat.ts'

const db = skillDatabase('scryde-x-2027')
const wind: ClientSkill = { id:1204, level:1, nameEn:'Wind Walk', nameRu:'', icon:'icon.skill1204',
  iconPanel:'', isDebuff:false, enchanted:false, enchantIcon:'', enchantSkillLevel:0, iconType:2,
  operateType:1, isMagic:1, castRange:400, hasNpcAnimation:false }
const ranks = [1,2,101,102,201].map(level => ({...wind,level,enchanted:level>100,enchantSkillLevel:level>100?2:0}))
const shared = { id:1204,allowShared:true }
const plan = (...targets:TriggerTarget[]) => planTriggers(db,ranks,targets)

test('one shared ID: default all ranks, explicit normal, route and individual scopes never widen', () => {
  const [whole] = plan(shared)
  assert(whole)
  assert.equal(whole.classes.length,4)
  assert.deepEqual(whole.changes,ranks.map(r=>({id:r.id,level:r.level,field:'is_magic',before:1,after:4})))
  const partial = plan({...shared,select:{kind:'ordinary'}},{...shared,select:{kind:'route',route:2}},
    {...shared,select:{kind:'levels',levels:[102]}})
  assert.deepEqual(partial.map(p=>p.changes.map(c=>c.level)),[[1,2],[201],[102]])
  assert.throws(()=>plan({id:1204}),/shared/i)
  assert.throws(()=>plan({...shared,allowShared:1} as unknown as TriggerTarget),/shared/i)
  assert.throws(()=>plan(shared,{...shared,select:{kind:'route',route:1}}),/overlap/i)
  for (const select of [{kind:'route',route:0},{kind:'route',route:3},{kind:'art'},null,
    ...[[],[0],[1,1],[1,3]].map(levels=>({kind:'levels',levels}))])
    assert.throws(()=>plan({...shared,select} as TriggerTarget))
})

test('a linked status is reported, not selected; a name or texture is never an address', () => {
  const source = {...wind,id:1542,nameEn:'Counter Critical',icon:'icon.skill1542'}
  const effect = {...source,id:6059,isMagic:4}
  const [p] = planTriggers(db,[source,effect],[{id:1542,allowShared:true}])
  assert.deepEqual(p?.produces,[6059])
  assert.deepEqual(p?.changes.map(c=>c.id),[1542])
  assert.throws(()=>planTriggers(db,[source,effect],[{id:6059,allowShared:true}]),/native/)
  assert.throws(()=>plan({id:999999}),/unknown/i)
})

test('no general request can opt into a diagnostic category or cherry-pick a broken family', () => {
  for (const row of [{...wind,id:176,nameEn:'Frenzy',isMagic:0},{...wind,id:264,nameEn:'Song of Earth',isMagic:3},
    {...wind,id:321,nameEn:'Blinding Blow',isMagic:0},{...wind,isDebuff:true},{...wind,operateType:2}])
    assert.throws(()=>planTriggers(db,[row],[{id:row.id,allowShared:true}]))
  assert.throws(()=>planTriggers(db,[wind,{...wind,level:2,isDebuff:true}],[{...shared,select:{kind:'levels',levels:[1]}}]))
})

test('the only trigger transition is a supported original type to numeric 4; no duplicate cells', async () => {
  const bytes = new Uint8Array()
  const c:DatTriggerChange = {id:1204,level:1,field:'is_magic',before:1,after:4}
  for (const invalid of [{before:2},{before:4},{before:'1'},{after:1},{after:'4'},{id:0},{level:0},
    {field:'is_debuff'},{field:'icon'},{field:'operate_type'}])
    await assert.rejects(writeSkillGroup(bytes,[{...c,...invalid} as DatTriggerChange]),/Invalid/)
  await assert.rejects(writeSkillGroup(bytes,[c,c]),/Duplicate/)
  await assert.rejects(writeSkillIcons(bytes,[c as unknown as DatIconChange]),/Invalid/)
})
