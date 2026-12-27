import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorkspace } from 'datelier/sdk'
import { writeSkillIcons, type DatIconChange } from '../../src/skill-icons/dat.ts'
import { skillInputs } from '../../tools/skill-inputs.ts'

const path = 'skillgrp.dat'
const plan: DatIconChange[] = [
  { id: 631, level: 1, field: 'icon', before: 'icon.skill0141', after: 'ProAtHome_Icons.Normal' },
  { id: 1086, level: 101, field: 'icon', before: 'icon.skill1086', after: 'ProAtHome_Icons.Enchanted' },
  { id: 631, level: 1, field: 'icon_panel', before: 'icon.panel_2', after: 'ProAtHome_Icons.Panel' },
]

test('Scryde: one encrypted DAT, two keys, three targeted slots and no other differences', async () => {
  const fixture = skillInputs()
  const original = (await fixture.load([path], 'Scryde')).get(path)!
  const copy = new Uint8Array(original)
  const output = await writeSkillIcons(copy, plan)
  assert.deepEqual(copy, new Uint8Array(original))
  const sdk = createWorkspace([{ path, bytes: original }, { path: 'result/' + path, bytes: output }])
  const diff = await sdk.compare(path, 'result/' + path)
  assert.equal(diff.length, 2)
  const actual = diff.flatMap(({ before, after, fields }) => fields.map(field => ({
    id: before!.skill_id, level: before!.skill_level, field, before: before![field], after: after![field],
  })))
  assert.deepEqual(actual, [plan[0], plan[2], plan[1]])
  await fixture.verify()
})

test('Scryde: unchanged targets are validated, stale or absent targets reject the entire plan', async () => {
  const fixture = skillInputs()
  const original = (await fixture.load([path], 'Scryde')).get(path)!
  const same = { ...plan[0]!, after: plan[0]!.before }
  assert.deepEqual(await writeSkillIcons(original, [same]), new Uint8Array(original))
  await assert.rejects(writeSkillIcons(original, [...plan, { ...same, level: 2, before: 'Other.Path' }]), /Stale.*631:2/)
  await assert.rejects(writeSkillIcons(original, [plan[0]!, { ...same, level: 99999 }]), /Missing skill rank/)
  await fixture.verify()
})
