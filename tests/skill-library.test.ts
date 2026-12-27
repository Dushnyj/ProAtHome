import test from 'node:test'
import assert from 'node:assert/strict'
import { bindSkills, skillDatabase, type ClientSkill } from '../src/skills/index.ts'

const db = skillDatabase('scryde-x-2027')
function skill(overrides: Partial<ClientSkill> = {}): ClientSkill {
  return { id: 1204, level: 1, nameEn: 'Wind Walk', nameRu: '', icon: 'icon.skill1204',
    iconPanel: '', isDebuff: false, enchanted: false, enchantIcon: '', enchantSkillLevel: 0,
    iconType: 2, operateType: 1, isMagic: 1, castRange: 400, hasNpcAnimation: true, ...overrides }
}

test('replaced graphics and NPC animation do not change membership; stale IDs do not silently rebind', () => {
  const d = bindSkills(db, [skill({ icon: 'ProAtHome_Icons.myWind' }),
    skill({ level: 2, nameEn: 'Unrelated' }), skill({ id: 4342 })])
  assert(d.inspect(1204, 1)?.categories.includes('BUFF'))
  assert(d.inspect(1204, 1)?.owners.includes('97'))
  assert.equal(d.inspect(1204, 2)?.owners.length, 0)
  assert(d.conflicts.some(x => x.id === 1204 && x.level === 2))
  assert.equal(d.inspect(4342, 1)?.owners.length, 0)
  assert.equal(d.inspect(4342, 1)?.skill.hasNpcAnimation, true)
  assert.throws(() => bindSkills(db, [skill(), skill()]))
})

test('missing names cannot validate ownership, renamed talents do not stay active in family lookup', () => {
  const d = bindSkills(db, [skill({ nameEn: '' }), skill({ id: 93615, nameEn: 'Unrelated' })])
  assert.equal(d.inspect(1204, 1)?.issue?.reason, 'no-label')
  assert.deepEqual(d.inspect(1204, 1)?.owners, [])
  assert.equal(d.inspect(93615, 1)?.issue?.reason, 'name')
  assert.deepEqual(d.family(93615)?.talents, [])
  assert.equal(db.talents?.forSkill(93615).length, 21)
})

test('enchants use explicit base ranks; no inference from a missing rank or a texture', () => {
  const d = bindSkills(db, [
    skill(), skill({ level: 101, enchanted: true, enchantSkillLevel: 1, isDebuff: true }),
    skill({ level: 201, enchanted: true, enchantSkillLevel: 7 }),
    skill({ level: 5, icon: 'Icon.skill1204' }), skill({ level: 6, icon: 'Icon.other' }),
  ])
  assert.equal(d.family(1204)?.routes.length, 2)
  assert.equal(d.family(1204)?.icons.length, 2)
  assert.equal(d.inspect(1204, 101)?.skill.isDebuff, true)
  assert(d.inspect(1204, 101)?.owners.includes('97'))
  assert.equal(d.inspect(1204, 201)?.owners.length, 0)
  assert.deepEqual(d.unlinkedEnchantments.map(x => x.level), [201])
})

test('ambiguous and seasonal claims cannot leak into ordinary learned ranks', () => {
  const power = db.forClass('3').rows.find(a => a.name === 'Power Crush')
  assert(power && power.skillId === null && power.candidates.length > 1)
  assert.deepEqual(db.forClass('105').rows.filter(x => x.name === 'Prophecy of Water').map(a => a.skillId).sort(),
    [1355, 93761])
  assert.deepEqual(db.owners(93852), [])
  assert.equal(db.seasonForSkill(93852)[0]?.key, 'wild-rose')
  const ability = db.talents?.forSkill(93156)
  assert.deepEqual(ability?.map(x => x.grants.length).sort(), [1,3])
  assert.equal(db.talents?.forIcon('TalentIcon_93386').some(t => t.name === 'Extra Haste'), true)
})

test('new-class cards are not mistaken for verified client identities', () => {
  const lib = bindSkills(db, [skill({ id: 93852, nameEn: 'Unrelated' })])
  assert.equal(lib.family(93852)?.season.length, 0)
  assert.deepEqual(lib.inspect(93852, 1)?.season, [])
  assert.equal(db.seasonForSkill(93852).length, 1)
})
