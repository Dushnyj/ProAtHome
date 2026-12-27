import assert from 'node:assert/strict'
import test from 'node:test'
import { bindSkills,readSkills,skillDatabase } from '../../src/skills/index.ts'
import { reviewStatus,reviewedStatusIds } from '../../src/skills/status-review.ts'
import { triggerCatalogue } from '../../src/triggers/catalogue.ts'
import { planTriggers } from '../../src/triggers/plan.ts'
import { skillInputs } from '../../tools/skill-inputs.ts'

test('Scryde: 22 mixed records, Harvest and all three linked effects agree with the client copies',async()=>{
  const input = skillInputs()
  const files = await input.load(['skillgrp.dat','skillname-e.dat','skillname-ru.dat'],'Scryde')
  const db = skillDatabase('scryde-x-2027')
  const rows = await readSkills(files)
  const lib = bindSkills(db,rows)
  const cards = new Map(triggerCatalogue(db,rows).map(c=>[c.id,c]))
  const carriers = [40,59,73,121,341,441,1311,1349,1363,1416,1561,20006,93863]
  const preserve = [321,368,369,409,438,1505,92892,93061]
  const separate = [93518,93865]
  assert.deepEqual([...reviewedStatusIds].sort((a,b)=>a-b),[...carriers,...preserve,...separate].sort((a,b)=>a-b))
  for (const id of reviewedStatusIds) {
    const card = cards.get(id)!
    const family = lib.family(id)!
    const roles = new Set(family.levels.flatMap(r=>lib.inspect(id,r.level)!.categories))
    const review = reviewStatus(family,roles)!
    assert.equal(review.name,card.nameEn)
    assert.equal(review.decision,carriers.includes(id)?'carrier':separate.includes(id)?'separate':'preserve',String(id))
    assert.equal(roles.size>1,id!==93865)
    assert.deepEqual(new Set(card.roles),roles,'status must not discard icon editor roles: '+id)
    assert.equal(card.category==='buff',carriers.includes(id),String(id))
  }
  for (const [from,to,kind,magic,hostile] of [
    [93518,93545,'buff',4,false],[93863,93864,'debuff',0,true],[93865,93866,'buff',4,false],
  ] as const) {
    const card = cards.get(from)!, target = cards.get(to)!
    const review = reviewStatus(lib.family(from)!,new Set(card.roles))!
    assert.equal(review.effectId,to)
    assert.equal(review.effectKind,kind)
    assert.equal(review.carrierId,hostile ? from : to)
    assert(target.levels.every(r=>r.isMagic===magic && r.isDebuff===hostile))
    assert.equal(target.category,hostile ? 'blocked' : 'native')
    assert(target.triggeredBy.includes(from))
  }
  const edits = planTriggers(db,rows,carriers.map(id=>({id,allowShared:true})))
  const changes = edits.flatMap(e=>e.changes)
  assert.equal(changes.length,284)
  assert.deepEqual(new Set(changes.map(r=>r.id)),new Set(carriers))
  assert.deepEqual(changes.filter(r=>r.id===93863),[{id:93863,level:1,field:'is_magic',before:1,after:4}])
  // The missing hostile endpoint must revoke the exception even when the
  // primary skill itself looks unchanged and has a book in the X profile.
  const armor = rows.filter(r=>r.id===93863)
  assert.equal(triggerCatalogue(db,armor)[0]?.review?.decision,'mismatch')
  assert.throws(()=>planTriggers(db,armor,[{id:93863}]))
  await input.verify()
})
