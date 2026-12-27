import assert from 'node:assert/strict'
import test from 'node:test'
import { writeSkillIcons, type DatIconChange } from '../src/skill-icons/dat.ts'

const change: DatIconChange = {
  id: 1086, level: 101, field: 'icon', before: 'icon.skill1086', after: 'ProAtHome_Icons.Haste',
}

test('empty plans return detached bytes even with Buffer input', async () => {
  const input = Buffer.from([1, 2, 3])
  const result = await writeSkillIcons(input, [])
  assert.deepEqual(result, new Uint8Array([1, 2, 3]))
  result.fill(0)
  assert.equal(input[0], 1)
})

test('duplicate cells, non-physical ranks and unsupported columns fail before opening a DAT', async () => {
  const bytes = new Uint8Array()
  await assert.rejects(writeSkillIcons(bytes, [change, { ...change, after: 'Other.Icon' }]), /Duplicate/)
  for (const invalid of [{ level: 0 }, { level: 1.5 }, { id: -1 }, { id: NaN }, { field: 'enchant_icon' },
    { field: '__proto__' }, { before: null }, { after: 12 }])
    await assert.rejects(writeSkillIcons(bytes, [{ ...change, ...invalid } as DatIconChange]), /Invalid skill icon change/)
})

test('a malformed input never produces a replacement file', async () => {
  await assert.rejects(writeSkillIcons(new Uint8Array([1, 2, 3]), [change]), /GamekitData413/)
})
