import test from 'node:test'
import assert from 'node:assert/strict'
import { skillDatabase, type ClientSkill } from '../src/skills/index.ts'
import { planSkillIcons, requireApproval, type IconTarget } from '../src/skill-icons/plan.ts'

const db = skillDatabase('scryde-x-2027')
function wind(level: number, patch: Partial<ClientSkill> = {}): ClientSkill {
  return { id: 1204, level, nameEn: 'Wind Walk', nameRu: '', icon: 'icon.skill1204',
    iconPanel: '', isDebuff: false, enchanted: level > 100, enchantIcon: '', enchantSkillLevel: level > 100 ? 1 : 0,
    iconType: 2, operateType: 1, isMagic: 1, castRange: 400, hasNpcAnimation: true, ...patch }
}
const rows = [wind(1,{iconPanel:'Icon.panel'}),wind(2,{icon:'icon.second'}),wind(101),wind(102),
  wind(201),wind(1,{ id: 98765 })]
const all = { id:1204, select:{kind:'all'} } as const
const plan = (...targets: IconTarget[]) => planSkillIcons(db, rows, targets)
const ranks = (target: IconTarget) => plan(target)[0]!.rows.map(r => r.level)

test('family, selected ranks, ordinary levels, one enchant route and artwork stay inside the chosen ID', () => {
  assert.deepEqual(ranks(all), [1,2,101,102,201])
  assert.deepEqual(ranks({ id:1204, select:{kind:'ordinary'} }), [1,2])
  assert.deepEqual(ranks({ id:1204, select:{kind:'levels', levels:[201,1]} }), [1,201])
  assert.deepEqual(ranks({ id:1204, select:{kind:'route', route:1} }), [101,102])
  assert.deepEqual(ranks({ id:1204, select:{kind:'art', path:'Icon.Skill1204'} }), [1,101,102,201])
  assert.deepEqual(ranks({ ...all, field:'icon_panel' }), [1])
})

test('shared classes require consent; an unrelated ID with the same artwork does not', () => {
  const report = plan(all)
  assert.deepEqual(report[0]!.rows[0]!.owners.slice().sort(), ['105','112','97','98'])
  assert(report[0]!.shared)
  assert.throws(() => requireApproval(report), /shared/i)
  requireApproval(plan({ ...all, allowShared:true }))
  const other = plan({ ...all, id:98765 })
  assert.equal(other[0]!.shared,false)
  requireApproval(other)
})

test('fail closed on a duplicate, a missing or overlapping rank, a stale label, empty panel or invalid selector', () => {
  const levels = (...levels: number[]): IconTarget => ({ id:1204, select:{kind:'levels', levels} })
  for (const bad of [[],[1,2,1],[1,99],[1,0]]) assert.throws(() => plan(levels(...bad)))
  assert.throws(() => plan(all, levels(2)))
  assert.throws(() => plan({ ...levels(1,2), field:'icon_panel' }))
  assert.throws(() => plan({ id:1204, select:{kind:'route',route:4} }))
  assert.throws(() => plan({ ...all, field:'enchant_icon' } as unknown as IconTarget))
  assert.throws(() => planSkillIcons(db, [wind(1, { nameEn:'Wrong' })], [all]))
  assert.throws(() => planSkillIcons(db, [wind(101)], [all]), /base/i)
  assert.equal(plan(levels(1),{ ...levels(1), field:'icon_panel' }).length,2)
})
