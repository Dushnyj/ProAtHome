import assert from 'node:assert/strict'
import test from 'node:test'
import { readSkills, skillDatabase } from '../../src/skills/index.ts'
import { triggerCatalogue } from '../../src/triggers/catalogue.ts'
import { planTriggers } from '../../src/triggers/plan.ts'
import { skillInputs } from '../../tools/skill-inputs.ts'

test('Scryde X: trigger catalogue separates active buffs, native statuses and effects using verified copies', async () => {
  const inputs = skillInputs()
  const files = await inputs.load(['skillgrp.dat','skillname-e.dat','skillname-ru.dat'],'Scryde')
  const rows = await readSkills(files)
  const db = skillDatabase('scryde-x-2027')
  const entries = triggerCatalogue(db,rows)
  const byId = new Map(entries.map(e=>[e.id,e]))
  assert.equal(byId.size,entries.length)
  const counts = new Map<string,number>()
  for (const {category} of entries) counts.set(category,(counts.get(category) ?? 0)+1)
  assert.deepEqual(Object.fromEntries(counts),{buff:281,custom:16,mixed:9,toggle:38,song:46,native:194,blocked:1142})
  const eligible = entries.filter(e=>e.category==='buff')
  const ranks = eligible.flatMap(e=>e.levels)
  assert.equal(ranks.length,8863)
  const all = planTriggers(db,rows,eligible.map(({id})=>({id,allowShared:true})))
  assert.deepEqual(all.flatMap(e=>e.changes),ranks.map(r=>({
    id:r.id,level:r.level,field:'is_magic',before:r.isMagic,after:4,
  })))
  assert.equal(eligible.filter(e=>e.classes.length>1).length,108)
  assert.equal(eligible.filter(e=>e.talentCards.length).length,14)
  assert.equal(eligible.filter(e=>e.seasonalClasses.length).length,54)
  assert.equal(eligible.filter(e=>e.levels.some(r=>r.enchanted)).length,152)
  assert(eligible.every(e=>e.classes.length && e.reasons.length===0 && e.roles.includes('BUFF') &&
    (e.roles.length===1 || e.review?.decision==='carrier' && e.review.carrierId===e.id)))
  assert(ranks.every(r=>!r.isDebuff && r.operateType===1 && (r.isMagic===0 || r.isMagic===1)))
  for (const [id,type] of [[1086,'buff'],[1204,'buff'],[4,'buff'],[1542,'buff'],[176,'custom'],
    [264,'song'],[271,'song'],[321,'mixed'],[93748,'buff'],[93747,'native'],[5576,'native'],
    [93548,'blocked'],[93995,'blocked'],[93996,'blocked'],[5450,'blocked'],[5452,'blocked']] as const)
    assert.equal(byId.get(id)?.category,type,String(id))
  assert.equal(byId.get(1086)?.levels.length,62)
  assert.equal(byId.get(1204)?.levels.length,62)
  assert.equal(byId.get(1397)?.levels.length,123)
  assert.deepEqual(byId.get(6059)?.triggeredBy,[1542])
  assert.deepEqual(byId.get(5576)?.triggeredBy,[655])
  assert(byId.get(5576)?.customDebuff)
  assert(!byId.get(655)?.customDebuff)
  assert.equal(byId.get(93559)?.talentCards.length,1)
  assert.equal(byId.get(93748)?.seasonalClasses.length,1)
  assert.deepEqual(byId.get(93904)?.reasons,['unconfirmed'])
  for (const row of rows) {
    const current = byId.get(row.id)
    if (row.isMagic===4) assert(current && ['native','blocked'].includes(current.category))
    if (current) assert(current.levels.includes(row))
  }
  await inputs.verify()
})
