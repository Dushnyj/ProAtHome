import test from 'node:test'
import assert from 'node:assert/strict'
import source from '../assets/skills/talents.json' with { type: 'json' }
import { readTalentCatalog, talentCatalog, talentGrant, talentRules } from '../src/skills/talents.ts'

test('two shared branches, one master tree per II/III pair; X adds two independent trees', () => {
  const base = talentCatalog('scryde'), season = talentCatalog('scryde-x-2027')
  assert.deepEqual(talentRules, { minLevel: 40, maxPoints: 58, branchLimit: 29 })
  assert.equal(base.slots.length, 48 + 36 * 24)
  assert.equal(season.slots.length, 48 + 38 * 24)
  assert.equal(new Set(season.slots.map(s => s.cardId)).size, 346)
  assert.equal(new Set(season.slots.map(s => s.icon)).size, 297)
  assert.equal(season.slots.filter(s => s.evidence === 'inferred').length, 13)
  assert.ok(base.slots.every(s => s.evidence === 'wiki'))
  assert.equal(base.slots.filter(s => s.classKey === null).length, 48)
  assert.deepEqual(base.forClass('wild-rose'), [])
  assert.deepEqual(season.forClass('54'), []) // Scavenger has two possible advancements
  for (const { second, third } of source.masters) {
    const slots = season.forClass(second)
    assert.equal(slots, season.forClass(third))
    assert.equal(slots.length, 72)
    assert.equal(new Set(slots.map(s => s.branch + ':' + s.row + ':' + s.column)).size, 72)
    assert.ok(slots.every(s => s.classKey === (s.branch === 'master' ? third : null)))
  }
  assert.equal(base.forSkill(93615).length, 20)
  assert.equal(season.forSkill(93615).length, 21)
  assert.equal(season.forSkill(93993, 2).length, 1)
  assert.equal(season.forSkill(93993).length, 1)
  assert.equal(season.forSkill(93993)[0]?.evidence, 'inferred')
  assert.deepEqual(season.forSkill(93995), []) // triggered effect, not the Stone Grip talent
  assert.equal(season.forSkill(93579)[0]?.kind, 'toggle')
})

test('rank, granted skill level and character level are independent dimensions', () => {
  const tree = talentCatalog('scryde')
  const rows = tree.slots.flatMap(s => s.grants)
  assert.equal(rows.length, 2584)
  assert.equal(rows.filter(r => !r).length, 41)
  assert.equal(new Set(rows.flatMap(r => r ? [r.skillId] : [])).size, 331)
  assert.equal(new Set(rows.flatMap(r => r ? [r.skillId + ':' + r.level] : [])).size, 847)
  const [flame] = tree.forSkill(93563, 2)
  assert.ok(flame)
  assert.deepEqual(flame.growth, [40, 74])
  assert.equal(talentGrant(flame, 1, 39), null)
  assert.equal(talentGrant(flame, 1, 40)?.level, 2)
  assert.deepEqual(tree.forSkill(93563, 3), []) // growth is not an explicit grant
  const rain = tree.forSkill(93156, 1)
  assert.equal(rain.length, 2)
  const female = rain.find(s => s.classKey === '133')!, judge = rain.find(s => s.classKey === '136')!
  assert.equal(talentGrant(female, 1, 44)?.skillId, 93156)
  assert.equal(talentGrant(judge, 1, 44), null)
  assert.equal(talentGrant(judge, 3, 43), null)
  assert.equal(talentGrant(judge, 3, 44)?.skillId, 93156)
  assert.throws(() => talentGrant(judge, 4, 44), RangeError)
})

test('a shared graphic cannot collapse several grants; dependency refers to the source card', () => {
  const catalog = talentCatalog('scryde-x-2027')
  const same = catalog.forIcon('ScrydeIcon.Talent_Window.TalentIcon_93386')
  assert.equal(same, catalog.forIcon('talenticon_93386'))
  assert.deepEqual(new Set(same.map(s => s.name)), new Set(['Extra Haste', 'Warrior Haste', 'Knight Haste']))
  assert.deepEqual(catalog.forIcon('Other.Talent_Window.TalentIcon_93386'), [])
  const murderer = catalog.slots.find(s => s.name === 'Murderer')!
  assert.equal(catalog.slots.find(s => s.cardId === murderer.requires)?.name, 'Curse Power')
  assert.equal(murderer.requiredPoints, 28)
  assert.ok(Object.isFrozen(same) && Object.isFrozen(murderer.grants[0]))
})

test('corrupt talent snapshots fail before any class can be queried', () => {
  const reject = (edit: (data: typeof source) => void) => {
    const data = structuredClone(source)
    edit(data)
    assert.throws(() => readTalentCatalog(data, 'scryde-x-2027'), /talent/i)
  }
  reject(d => { d.masters[1]!.second = d.masters[0]!.third })
  reject(d => { d.masters[0]!.second = '1' })
  reject(d => { d.masters.pop() })
  reject(d => { d.masters[0]!.slots.pop() })
  reject(d => { d.common[5] = d.common[2]! })
  reject(d => { d.common[0] = d.cards.length })
  reject(d => { d.cards[0]!.grants[0]!.id = -1 })
  reject(d => { d.cards[0]!.requires = d.common[23]! })
  reject(d => { d.cards.find(s => s.name === 'Flame Burst')!.growth.reverse() })
})
