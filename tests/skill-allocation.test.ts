import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateTalents, talentCatalog } from '../src/skills/index.ts'

const tree = talentCatalog('scryde-x-2027')
const cards = tree.forClass('88').filter(s => s.branch === 'attack')
function choice(i: number, rank: number) {
  return { cardId: cards[i]!.cardId, rank }
}
const open = [0,1,4,5,8,9].map(n => choice(n, 4))
open.push(choice(12, 3))

test('a later row cannot unlock itself; exact slot membership, rank and points are required', () => {
  const check = (v: typeof open, budget = 58) => evaluateTalents(tree, '88', v, 80, budget)
  assert.throws(() => check([choice(4,4), choice(5,4)]), /locked/i)
  assert.throws(() => check([choice(0,4),choice(1,4),choice(2,1)]), /row/i)
  assert.throws(() => check([choice(0,1),choice(0,2)]), /duplicate/i)
  assert.throws(() => check([choice(0,5)]), /rank/i)
  assert.throws(() => check(open, 26), /budget/i)
  assert.throws(() => check([{cardId: tree.forSkill(93993)[0]!.cardId, rank: 1}]), /unavailable/i)
  assert.throws(() => evaluateTalents(tree, '88', open, 39, 27), /level/i)
})

test('Murderer requires Curse Power independently of the spent point threshold', () => {
  const finish = (i: number) =>
    evaluateTalents(tree, '88', [choice(21,1), ...open, choice(i,1)], 85, 29)
  assert.throws(() => finish(16), /prerequisite/i)
  const result = finish(17)
  assert.equal(result.spent, 29)
  assert.equal(result.picks.find(x => x.slot.name === 'Murderer')?.grant?.skillId, 93352)
})
