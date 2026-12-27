import assert from 'node:assert/strict'
import test from 'node:test'
import { skillDatabase } from '../src/skills/database.ts'
import { auditLineages } from '../src/skills/lineage-audit.ts'

test('Hierophant replaces its own earlier Counter Critical without losing either historical source', () => {
  for (const profile of ['scryde','scryde-x-2027'] as const) {
    const db = skillDatabase(profile)
    const ids = (level:number) => db.forClass('98',{level}).direct
      .filter(s=>s.name==='Counter Critical').map(s=>s.skillId)
    assert.deepEqual(ids(77),[])
    assert.deepEqual(ids(78),[93748])
    assert.deepEqual(ids(82),[93748])
    assert.deepEqual(ids(83),[1542])
    assert.deepEqual(ids(85),[1542])
    assert(!db.owners(93748,1).includes('98'))
    assert(db.possibleOwners(93748,1).includes('98'))
    assert(db.owners(1542,1).includes('98'))
  }
})

test('all paths preserve removed ranks as historical only and do not invent tree coverage from a seasonal claim', () => {
  const db = skillDatabase('scryde-x-2027')
  const {classes,checks,issues,gaps} = auditLineages(db)
  assert.deepEqual(issues,[])
  assert.equal(checks.client,false)
  assert.deepEqual(classes.map(p=>p.key),db.graph.all.filter(p=>p.tier===3).map(p=>p.key))
  assert.deepEqual(classes.filter(c=>c.partial).map(c=>c.key).sort(),['tectonic-ranger','wild-rose'])
  const inspector = classes.find(c=>c.key==='136')!
  assert.deepEqual(inspector.routes.map(r=>r.path),[['123','125','135','136'],['124','126','135','136']])
  assert(inspector.routes.every(r=>r.ordinary>inspector.ranks))
  const shared = db.acquisitions.find(a=>a.key==='43' && a.removedAt===3 && a.skillId!==null)!
  assert(db.possibleOwners(shared.skillId!,shared.level).includes('112'))
  assert(!db.owners(shared.skillId!,shared.level).includes('112'))
  assert(gaps.earlyLevels.some(a=>a.skillId===1268 && a.key==='17'))
  assert(gaps.inferredTalents.some(t=>t.classKey==='wild-rose' && t.name==='Stone Grip'))
})

test('High Five offers require opt-in and do not become Scryde teachers', () => {
  const db = skillDatabase('high-five')
  const {classes,checks,issues} = auditLineages(db)
  assert.deepEqual(issues,[])
  const offers = db.acquisitions.filter(a=>a.method==='transfer')
  assert(offers.length>0)
  assert.equal(checks.transferOffers,offers.length)
  for (const c of classes) for (const route of c.routes)
    assert.equal(route.transferOffers,offers.filter(a=>route.path.includes(a.key)).length)
  assert(!skillDatabase('scryde').acquisitions.some(a=>a.method==='transfer'))
})

test('audit detects wrong class levels, historical owners and talent ownership independently of count totals', () => {
  const x = skillDatabase('scryde-x-2027')
  const talents = x.talents!
  const {issues} = auditLineages({
    ...x,
    owners:(id,rank)=>id===1040 && rank===1 ? [] : x.owners(id,rank),
    possibleOwners:(id,rank)=>id===93748 && rank===1 ? [] : x.possibleOwners(id,rank),
    talents:{...talents,forSkill:(id,rank)=>id===93993 && rank===2 ? [] : talents.forSkill(id,rank)},
    forClass(key,options) {
      const actual = x.forClass(key,options)
      return key==='98' && options?.level===83 ? {...actual,rows:x.learned(key,{level:82})} : actual
    },
  })
  assert(issues.includes('Owners: 1040:1'))
  assert(issues.includes('Historical owners: 93748:1'))
  assert(issues.includes('Talent sources: 93993:2'))
  assert(issues.some(s=>s.startsWith('Learning: ') && s.endsWith('/98 at 83')))
})
