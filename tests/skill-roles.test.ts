import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import registry from '../assets/skills/roles.json' with { type:'json' }
import { bindSkills, skillDatabase, type ClientSkill } from '../src/skills/index.ts'
import type { IconCard } from '../tools/studio/icon-catalogue.ts'
import { graph, jobs } from '../tools/studio/icon-labels.ts'
import { inBranch } from '../tools/studio/icon-branches.ts'

const raw = unzipSync(readFileSync('assets/skills/catalogue.bin'),{filter:f => f.name === 'catalogue.json'})
const {cards}:{cards:IconCard[]} = JSON.parse(strFromU8(raw['catalogue.json']!))
const skills = cards.filter(c => c.card === null && !c.categories.includes('PASSIVE'))
const roles = new Map(registry.map(row => [row.id,row]))
const skill = (id:number) => skills.find(c => c.id === id)!

test('skill functions overlap; damage, control and recovery resources are distinct', () => {
  for (const id of [93586,93587,93588,93589]) {
    assert.ok(skill(id).categories.includes('ATTACK'))
    assert.ok(skill(id).categories.includes('DEBUFF'))
  }
  assert.deepEqual(skill(1147).categories,['ATTACK'])
  assert.deepEqual(skill(92857).categories,['ATTACK','HEAL'])
  assert.deepEqual(skill(1020).categories,['HEAL','CLEANSE'])
  assert.ok(skill(440).categories.includes('CP'))
  assert.ok(!skill(440).categories.includes('HEAL'))
  assert.ok(!skill(1044).categories.includes('HEAL'),'a regeneration modifier is not a heal')
  assert.ok(!skill(1540).categories.includes('DEBUFF'),'self protection is not a hostile debuff')
  const se = graph.all.find(p => p.name === 'Shillien Elder')!
  const branch = skills.filter(c => inBranch(se.key,c.classes))
  for (const id of [1011,1015,1027,1216,1217,1219,1401,1402,1553,92890]) {
    assert.ok(branch.some(c => c.id===id && c.categories.includes('HEAL')),String(id))
  }
  for (const id of [1013,1428]) {
    assert.ok(branch.some(c => c.id===id && c.categories.includes('MP')))
    assert.ok(!skill(id).categories.includes('HEAL'))
  }
})

test('every active card in all class trees matches the reviewed roles without a catch-all', () => {
  assert.equal(roles.size,registry.length)
  assert.equal(skills.length,1085)
  assert.deepEqual(new Set(skills.map(c => c.id)), new Set(roles.keys()))
  for (const c of skills) {
    const row = roles.get(c.id)!
    const primary = c.categories.filter(k => !['TOGGLE','GRANT','EFFECT'].includes(k))
    assert.deepEqual(primary,row.roles,String(c.id))
    assert.deepEqual(c.routeRoles,row.routes,String(c.id))
    for (const route of Object.keys(row.routes ?? {})) {
      assert.ok(c.ranks.some(r => r.base && Math.floor(r.level/100)===Number(route)))
    }
  }
  for (const job of graph.all) {
    const rows = skills.filter(c => inBranch(job.key,c.classes))
    assert.ok(rows.length,job.name)
    assert.ok(rows.every(c => roles.has(c.id)),job.name)
  }
  for (const job of jobs) assert.ok(skills.some(c => c.classes.includes(job.key)),job.name)
  assert.equal(cards.filter(c => c.card!==null).length,346)
  assert.equal(cards.filter(c => c.categories.includes('PASSIVE')).length,453)
})

test('live skill data uses confirmed IDs and names, not an icon, a wiki category or an enchant-only flag', () => {
  const skill = (id:number,nameEn:string,level=1,base=0):ClientSkill => ({
    id,level,nameEn,nameRu:'',enchanted:!!base,enchantSkillLevel:base,enchantIcon:'',
    icon:'ProAtHome_Icons.custom', iconPanel:'',iconType:1,operateType:0,isMagic:1,
    isDebuff:!!base,castRange:0,hasNpcAnimation:false,
  })
  const lib = bindSkills(skillDatabase('scryde-x-2027'),[
    skill(1011,'Heal'),skill(1013,'Recharge'),skill(1147,'Vampiric Touch'),skill(1230,'Prominence',28),
    skill(1230,'Prominence',301,28),skill(1230,'Prominence',101,28),skill(93588,'Darkness Beam'),
    skill(93589,'Unrelated'),skill(97000,'Heal'),
  ])
  assert.deepEqual(lib.inspect(1011,1)?.categories,['HEAL'])
  assert.deepEqual(lib.inspect(1013,1)?.categories,['MP'])
  assert.deepEqual(lib.inspect(1147,1)?.categories,['ATTACK'])
  assert.deepEqual(lib.inspect(93588,1)?.categories,['ATTACK','DEBUFF'])
  assert.deepEqual(lib.inspect(1230,28)?.categories,['ATTACK'])
  assert.deepEqual(lib.inspect(1230,101)?.categories,['ATTACK'])
  assert.deepEqual(lib.inspect(1230,301)?.categories,['ATTACK','DEBUFF'])
  assert.deepEqual(lib.inspect(93589,1)?.categories,[])
  assert.deepEqual(lib.inspect(97000,1)?.categories,[])
})
