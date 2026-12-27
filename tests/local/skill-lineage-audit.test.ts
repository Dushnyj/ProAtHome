import assert from 'node:assert/strict'
import test from 'node:test'
import { skillDatabase } from '../../src/skills/database.ts'
import { readSkills } from '../../src/skills/client.ts'
import { auditLineages } from '../../src/skills/lineage-audit.ts'
import { skillInputs } from '../../tools/skill-inputs.ts'

test('lineage sources and talent modes agree with Scryde DAT; a reused talent ID with another mode is rejected', async () => {
  const input = skillInputs()
  const files = await input.load(['skillgrp.dat','skillname-e.dat','skillname-ru.dat'],'Scryde')
  const rows = await readSkills(files)
  const db = skillDatabase('scryde-x-2027')
  const report = auditLineages(db,rows)
  assert.deepEqual(report.issues,[])
  assert(report.checks.client)
  const slots = db.talents!.slots
  assert.equal(report.checks.talentSlots,slots.length)
  assert.equal(report.checks.grants,slots.flatMap(s=>s.grants).filter(Boolean).length)
  assert.equal(report.checks.investments,slots.flatMap(s=>s.grants).filter(g=>!g).length)
  assert.equal(report.checks.reverse,rows.length+new Set(rows.map(r=>r.id)).size)
  // Keep the ID and label unchanged. Checking the title alone would miss this.
  const altered = rows.map(r=>r.id===93993 && r.level===2 ? {...r,operateType:1} : r)
  const stale = auditLineages(db,altered)
  assert(stale.issues.some(s=>s.startsWith('Talent mode: ') && s.endsWith('93993:2')))
  await input.verify()
})
