import assert from 'node:assert/strict'
import test from 'node:test'
import type { ClientSkill } from '../src/skills/client.ts'
import type { SkillRole } from '../src/skills/roles.ts'
import { effectGraph } from '../src/skills/effects.ts'
import { reviewStatus } from '../src/skills/status-review.ts'

function row(id:number, name:string, patch:Partial<ClientSkill> = {}):ClientSkill {
  return {
    id, level:1, nameEn:name, nameRu:'', icon:'icon.sample', iconPanel:'', iconType:2, castRange:-1,
    enchanted:false, enchantIcon:'', enchantSkillLevel:0, hasNpcAnimation:false,
    operateType:1, isMagic:1, isDebuff:false, ...patch,
  }
}

const armor = row(93863,'Leaf Armor')
const slow = row(93864,'Leaf Armor',{isMagic:0,iconType:3,castRange:600,isDebuff:true})
const gambit = row(93518,'Final Gambit',{isMagic:0})
const evade = row(93545,'Final Gambit',{isMagic:4,castRange:400})

function inspect(rows:ClientSkill[], id:number, ...roles:SkillRole[]) {
  const produces = effectGraph(rows,'scryde-x-2027').from(id)
  return reviewStatus({id,levels:rows.filter(r=>r.id===id),produces}, new Set(roles))
}

test('a defensive carrier is eligible only with its own separate, verified hostile proc',()=>{
  const review = (...rows:ClientSkill[])=>inspect([armor,...rows],armor.id,'BUFF','DEBUFF')
  const r = review(slow)
  assert.equal(r?.decision,'carrier')
  assert.equal(r?.carrierId,armor.id)
  assert.equal(r?.effectId,slow.id)
  assert.equal(r?.effectKind,'debuff')
  assert.equal(inspect([armor,slow],slow.id,'DEBUFF'),undefined)
  assert.equal(inspect([armor,slow],armor.id,'BUFF')?.decision,'mismatch')
  for (const invalid of [[],[slow,slow],[{...slow,isDebuff:false}],[{...slow,isMagic:4}],
    [{...slow,iconType:2}],[{...slow,nameEn:'Other'}],[{...slow,nameRu:'Other'}],[{...slow,operateType:2}],
    [{...slow,castRange:-1}],[{...slow,enchantSkillLevel:2}],
    [slow,{...slow,enchanted:true,level:101,enchantSkillLevel:1}]]) {
    const result = review(...invalid)
    assert.equal(result?.decision,'mismatch')
    assert.equal(result?.carrierId,null)
    assert.equal(result?.effectId,null)
  }
})

test('instant effects have their own carriers; they never authorise changing the activation ID',()=>{
  const r = inspect([gambit,evade],gambit.id,'CLEANSE','BUFF')
  assert.equal(r?.decision,'separate')
  assert.equal(r?.carrierId,evade.id)
  assert.equal(r?.effectKind,'buff')
  const harvest = Array.from({length:10},(_,i)=>
    row(93865,"Nature's Harvest",{level:i+1,operateType:0,iconType:1,castRange:400}))
  const regen = harvest.map(r=>row(93866,"Nature's Regeneration",{level:r.level,isMagic:4}))
  const check = (status:ClientSkill[])=>inspect([...harvest,...status],93865,'BUFF')
  assert.equal(check(regen)?.decision,'separate')
  assert.equal(check(regen)?.carrierId,93866)
  assert.equal(check(regen.slice(1))?.decision,'mismatch')
  assert.equal(check(regen.map(r=>r.level===10 ? {...r,isMagic:1} : r))?.decision,'mismatch')
})

test('the full rank shape and effect flags matter, while art edits do not',()=>{
  const battle = row(121,'Battle Roar',{isMagic:0})
  const rows = [
    ...Array.from({length:6},(_,i)=>({...battle,level:i+1})),
    ...[1,2].flatMap(route=>Array.from({length:30},(_,i)=>({
      ...battle,level:100*route+i+1,enchanted:true,enchantSkillLevel:6,
    }))),
  ]
  const review = (levels:ClientSkill[])=>inspect(levels,121,'BUFF','HEAL')
  assert.equal(review(rows)?.decision,'carrier')
  assert.equal(review(rows.map(r=>({...r,icon:'Other.art'})))?.decision,'carrier')
  assert.equal(review(rows.slice(1))?.decision,'mismatch')
  for (const change of [{level:101},{level:231},{level:300},{enchantSkillLevel:5},{enchanted:false},
    {isMagic:4},{isDebuff:true},{castRange:50},{iconType:1},{nameEn:'Another skill'},{nameRu:'Another skill'}]) {
    const altered = rows.map(r=>r.level===230 ? {...r,...change} : r)
    assert.equal(review(altered)?.decision,'mismatch',JSON.stringify(change))
  }
  assert.equal(inspect(rows,121,'BUFF','HEAL','ATTACK')?.decision,'mismatch')
  assert.equal(inspect([{...battle,id:987654}],987654,'BUFF','HEAL'),undefined)
})
