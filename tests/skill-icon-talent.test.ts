import assert from 'node:assert/strict'
import test from 'node:test'
import { skillDatabase } from '../src/skills/index.ts'
import { buildTalentIcons, talentIconImpact } from '../src/skill-icons/talent.ts'

const db = skillDatabase('scryde-x-2027')
const image = { width: 64, height: 64, rgba: new Uint8Array(64 * 64 * 4) }

test('common, profession pair and repeated master card have different scopes, not different aliases', () => {
  const common = talentIconImpact(db, 0)
  assert.equal(common.classKeys.length, 76)
  assert.equal(common.shared, true)
  const pair = talentIconImpact(db, 57)
  assert.equal(pair.path, 'Talent_Window.TalentIcon_93491')
  assert.deepEqual(pair.classKeys, ['2', '88'])
  assert.deepEqual(pair.skillIds, [93491])
  const repeated = talentIconImpact(db, 94)
  assert.deepEqual(repeated.cardIds, [94])
  assert.equal(repeated.classKeys.length, 54)
  assert.equal(repeated.shared, true)
  assert(repeated.classKeys.includes('wild-rose'))
  assert(!talentIconImpact(skillDatabase('scryde'), 94).classKeys.includes('wild-rose'))
  assert.throws(() => talentIconImpact(skillDatabase('scryde'), 345), /Unknown talent/)
  assert.throws(() => talentIconImpact(skillDatabase('high-five'), 0), /Unknown talent/)
  assert.throws(() => talentIconImpact(db, 93491), /Unknown talent/)
})

test('different cards using one export need consent, even with matching artwork or batch requests', () => {
  const shared = talentIconImpact(db, 2)
  assert.equal(shared.shared, true)
  assert.deepEqual(shared.cardIds, [2, 102])
  assert.deepEqual(shared.skillIds, [93333, 93385])
  assert.equal(shared.classKeys.length, 76)
  assert.deepEqual(shared, talentIconImpact(db, 102))
  const source = new Uint8Array()
  for (const cardId of shared.cardIds) {
    assert.throws(() => buildTalentIcons(db, source, [{ cardId, image }]), /Shared talent texture/)
  }
  assert.throws(() => buildTalentIcons(db, source, [
    { cardId: 2, image, allowShared: true }, { cardId: 102, image },
  ]), /Shared talent texture/)
  assert.throws(() => buildTalentIcons(db, source, [
    { cardId: 2, image, allowShared: true },
    { cardId: 102, image: { ...image, rgba: image.rgba.slice().fill(42) }, allowShared: true },
  ]), /Conflicting talent/)
})

test('invalid images and duplicate cards are rejected before opening the package', () => {
  const source = new Uint8Array([5, 6])
  for (const invalid of [{ ...image, width: 32 }, { ...image, height: 32 }, { ...image, rgba: new Uint8Array(7) }])
    assert.throws(() => buildTalentIcons(db, source, [{ cardId: 0, image: invalid, allowShared:true }]), /64x64 RGBA/)
  const card = { cardId: 0, image, allowShared:true }
  assert.throws(() => buildTalentIcons(db, source, [{cardId:94,image}]), /Shared talent texture/)
  assert.throws(() => buildTalentIcons(db, source, [card, card]), /Duplicate talent/)
  assert.throws(() => buildTalentIcons(db, source, [card]))
  const empty = buildTalentIcons(db, source, [])
  assert.deepEqual(empty.changes, [])
  assert.deepEqual(empty.bytes, source)
  assert.notEqual(empty.bytes, source)
})
