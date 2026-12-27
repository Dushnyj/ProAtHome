import assert from 'node:assert/strict'
import test from 'node:test'
import { skillDatabase, type ClientSkill } from '../src/skills/index.ts'
import { triggerCatalogue } from '../src/triggers/catalogue.ts'

const db = skillDatabase('scryde-x-2027')
function wind(level = 1, patch:Partial<ClientSkill> = {}):ClientSkill {
  return { id:1204, level, nameEn:'Wind Walk', nameRu:'', icon:'icon.skill1204',
    iconPanel:'', isDebuff:false, enchanted:level > 100, enchantIcon:'', enchantSkillLevel:level > 100 ? 1 : 0,
    iconType:2, operateType:1, isMagic:1, castRange:400, hasNpcAnimation:true, ...patch }
}
const one = (...rows:ClientSkill[]) => triggerCatalogue(db,rows)[0]!

test('one class filter cannot isolate a shared status; ordinary and enchant routes remain addressable', () => {
  const rows = [wind(201),wind(2),wind(101),wind()]
  const [skill] = triggerCatalogue(db,rows)
  assert(skill)
  assert.equal(skill.category,'buff')
  assert.deepEqual(skill.classes.slice().sort(),['105','112','97','98'])
  assert.deepEqual(skill.levels.map(r=>r.level),[1,2,101,201])
  assert.deepEqual(rows.map(r=>r.level),[201,2,101,1])
  assert.throws(()=>one(wind(),wind()),/duplicate/i)
})

test('no family is offered for editing if even one rank is incompatible or unverified', () => {
  for (const patch of [{isDebuff:true},{isMagic:4},{isMagic:0},{isMagic:2},{operateType:2},
    {operateType:0},{nameEn:'Another skill'},{icon:'None'},{nameEn:'',nameRu:''}])
    assert.equal(one(wind(),wind(2,patch)).category,'blocked',JSON.stringify(patch))
  assert.equal(one(wind(101)).category,'blocked')
  assert.equal(one(wind(),wind(101,{enchantSkillLevel:2})).category,'blocked')
  assert.notEqual(triggerCatalogue(skillDatabase('high-five'),[wind()])[0]?.category,'buff')
  assert.equal(triggerCatalogue(db,[wind(1,{id:999999})]).length,0)
})

test('same name and art do not merge source with status; links do not grant the source profession', () => {
  const a = wind(1,{id:1542,nameEn:'Counter Critical',icon:'icon.skill1542'})
  const result = triggerCatalogue(db,[a,{...a,id:6059,isMagic:4}])
  const cause = result.find(t=>t.id===1542)!, status = result.find(t=>t.id===6059)!
  assert.equal(cause.category,'buff')
  assert.deepEqual(cause.produces,[6059])
  assert.equal(status.category,'native')
  assert.deepEqual(status.triggeredBy,[1542])
  assert.deepEqual(status.classes,[])
  assert.deepEqual(status.sourceClasses,cause.classes)
  assert.deepEqual(status.learningClasses,[])
})

test('custom debuffs, songs, toggles, mixed effects and unknown native markers stay distinct', () => {
  const entry = (id:number,nameEn:string,patch:Partial<ClientSkill>) => one(wind(1,{id,nameEn,...patch}))
  assert.equal(entry(176,'Frenzy',{isMagic:0}).category,'custom')
  assert.equal(entry(264,'Song of Earth',{isMagic:3}).category,'song')
  assert.equal(entry(321,'Blinding Blow',{isMagic:0}).category,'mixed')
  assert.equal(entry(60,'Fake Death',{isMagic:0,operateType:3}).category,'blocked')
  assert.equal(entry(999999,'Unknown',{isMagic:4}).category,'native')
  assert.equal(entry(999999,'Unknown',{isMagic:4,isDebuff:true}).category,'blocked')
  assert.equal(entry(1204,'Wind Walk',{isMagic:4,operateType:2}).category,'blocked')
  assert.equal(entry(1230,'Prominence',{}).category,'blocked')
  assert.equal(entry(1,'Triple Slash',{}).category,'blocked')
  assert.equal(entry(77,'Attack Aura',{operateType:3}).category,'toggle')
})

test('one learned rank does not authorize mismatched extra levels carrying the same ID', () => {
  const unexpected = wind(42,{nameEn:'Different service effect'})
  assert.equal(one(wind(),unexpected).category,'blocked')
  assert.equal(one(wind(),wind(101,{nameEn:'Another skill'})).category,'blocked')
  assert.equal(one(wind(),wind(2,{icon:'icon.skill0026'})).category,'buff')
})
