import test from 'node:test'
import assert from 'node:assert/strict'
import { skillInputs } from '../../tools/skill-inputs.ts'
import { diagnosticPlans } from '../../tools/trigger-diagnostics.ts'
import { readSkills } from '../../src/skills/index.ts'
import { datFile, labels } from '../../src/skill-icons/names.ts'

test('Scryde: diagnostic plans have fixed rank sets; no opportunistic fallbacks or linked IDs', async () => {
  const inputs = skillInputs()
  const rows = await readSkills(await inputs.load([datFile,...labels],'Scryde'))
  const { basic,extended } = diagnosticPlans(rows)
  assert.equal(basic.length,127)
  assert.equal(extended.length,192)
  assert.deepEqual(extended.slice(0,basic.length),basic)
  assert.deepEqual(new Set(basic.map(c=>c.id)),new Set([1086,1204,4,1542]))
  assert.deepEqual(new Set(extended.map(c=>c.id)),new Set([1086,1204,4,1542,176,264,271]))
  assert(extended.every(c=>c.field==='is_magic' && c.after===4))
  assert.throws(()=>diagnosticPlans(rows.filter(r=>r.id!==271 || r.level!==130)),/271/)
  assert.throws(()=>diagnosticPlans(rows.map(r=>r.id===176 ? {...r,isDebuff:true} : r)),/176/)
  assert.throws(()=>diagnosticPlans(rows.map(r=>r.id===1204 && r.level===201 ? {...r,enchantSkillLevel:1} : r)),/1204/)
  await inputs.verify()
})
