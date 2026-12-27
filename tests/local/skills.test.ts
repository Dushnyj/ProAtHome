import assert from 'node:assert/strict'
import test from 'node:test'
import { auditSkills, checkAudit } from '../../tools/skill-audit.ts'
import { readFileSync } from 'node:fs'
import { strFromU8, unzipSync } from 'fflate'
import { skillInputs } from '../../tools/skill-inputs.ts'
import { bindSkills, readSkills, skillDatabase, skillRoles } from '../../src/skills/index.ts'
import type { IconCard } from '../../tools/studio/icon-catalogue.ts'

test('ordinary and enchant roles in the offline editor agree with each eligible rank from the client copies', async () => {
  const input = skillInputs()
  const files = await input.load(['skillgrp.dat','skillname-e.dat','skillname-ru.dat'],'Scryde')
  const lib = bindSkills(skillDatabase('scryde-x-2027'),await readSkills(files))
  const zip = unzipSync(readFileSync('assets/skills/catalogue.bin'),{filter:f => f.name === 'catalogue.json'})
  const {cards}:{cards:IconCard[]} = JSON.parse(strFromU8(zip['catalogue.json']!))
  let active = 0
  for (const card of cards) {
    if (card.card !== null) continue
    const roles = skillRoles.filter(role => card.categories.includes(role))
    for (const rank of card.ranks) {
      const current = lib.inspect(card.id,rank.level)!
      const at = card.id + ':' + rank.level
      assert.equal(current.mode === 'passive',card.categories.includes('PASSIVE'),at)
      if (current.mode === 'passive') continue
      assert.ok(roles.length,at)
      assert.deepEqual(current.ordinaryRoles,roles,at)
      assert.equal(current.enchantRole,card.routeRoles?.[Math.floor(rank.level/100)],at)
      active++
    }
  }
  assert.equal(active,40_745)
  await input.verify()
})

test('skill trees, talent ranks, links, provenance and mipmaps match the verified Scryde snapshot', async () => {
  const report = await auditSkills()
  checkAudit(report)
  assert.equal(Object.keys(report.hashes).length, 11)
  assert.deepEqual(report.client, { rows: 73049, ids: 9917, enchanted: 37875, orphanedEnchants: 150 })
  assert.deepEqual(report.issues.missingBase.map(r => [r.id, r.count]), [[10,30],[301,30],[1072,60],[1565,30]])
  assert.equal(report.issues.disputedLevels.length, 3)
  assert.equal(report.issues.unassigned.length, 123)
  assert(report.issues.unassigned.every(a => a.candidates.length > 1 && a.skillId === null))
  assert.deepEqual(report.profileStats.map(p => [p.entries, p.assigned, p.effects, p.talentRanks]),
    [[17254,17254,12,0],[18534,18411,18,847],[18537,18414,33,881]])
  const { fields, statuses } = report.utx
  assert.deepEqual([statuses.missing, statuses.ambiguous, statuses.invalid, statuses.unavailable], [46,19,0,0])
  assert.deepEqual(fields.icon, { references: 73049, unresolved: 140, uniqueReferences: 3369,
    textures: 3301, sharedTextures: 1038 })
  assert.deepEqual(fields.talent, { references: 960, unresolved: 0, uniqueReferences: 297,
    textures: 297, sharedTextures: 35 })
  assert.equal(fields.icon_panel.references, 319)
  assert.deepEqual([report.utx.talentTextures, report.utx.decoded, report.utx.decodedLevels], [301,3661,5347])
})
