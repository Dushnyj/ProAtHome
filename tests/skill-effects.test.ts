import test from 'node:test'
import assert from 'node:assert/strict'
import type { ClientSkill } from '../src/skills/client.ts'
import { effectGraph } from '../src/skills/effects.ts'

function ranks(id: number, name: string, count: number, operateType: number, isDebuff = false): ClientSkill[] {
  return Array.from({ length: count }, (_, i) => ({
    id, level: i + 1, nameEn: name, nameRu: '', operateType, isDebuff, icon: 'icon.skill0000',
    iconPanel: '', castRange: -1, enchanted: false, enchantIcon: '', enchantSkillLevel: 0,
    hasNpcAnimation: false, iconType: 14, isMagic: 0,
  }))
}

test('curated links are directional hypotheses, independent of texture sharing and profile extensions', () => {
  const name = 'Warrior Ability - Haste'
  const rows = [...ranks(651, name, 1, 2), ...ranks(5572, name, 1, 1), ...ranks(1086, name, 1, 1),
    ...ranks(93993, 'Stone Grip', 3, 2), ...ranks(93995, 'Stone Grip', 10, 1, true)]
  const base = effectGraph(rows, 'high-five')
  assert.deepEqual(base.from(651).map(link => link.to), [5572])
  assert.equal(base.to(5572)[0]?.confidence, 'inferred')
  assert.equal(base.from(5572).length, 0)
  assert.equal(base.to(1086).length, 0)
  assert.equal(base.from(93993).length, 0)
  assert.equal(effectGraph(rows, 'scryde').from(93993).length, 0)
  const x = effectGraph(rows, 'scryde-x-2027')
  assert.equal(x.from(93993)[0]?.kind, 'debuff')
  assert.equal(x.to(93995)[0]?.via, 'proc')
})

test('incomplete, renamed or structurally changed targets invalidate only their specific relation', () => {
  const src = ranks(93521, 'Mental Weakness', 3, 2)
  const dst = ranks(93548, 'Mental Weakness', 3, 1, true)
  const separate = [...ranks(92495, 'Mental Weakness', 1, 2), ...ranks(92502, 'Mental Weakness', 1, 1, true)]
  const valid = effectGraph([...src, ...dst, ...separate], 'scryde')
  assert.deepEqual(valid.from(93521).map(e => e.to), [93548])
  for (const bad of [[], dst.slice(1), [dst[0]!, dst[0]!, dst[2]!],
    dst.map(r => ({ ...r, nameEn: 'Unrelated' })), dst.map(r => ({ ...r, isDebuff: false }))]) {
    const graph = effectGraph([...src, ...bad, ...separate], 'scryde')
    assert.ok(graph.conflicts.some(c => c.from === 93521 && c.to === 93548))
    assert.equal(graph.from(93521).length, 0)
    assert.equal(graph.to(93548).length, 0)
    assert.deepEqual(graph.from(92495).map(e => e.to), [92502])
  }
})

test('a spell may have a debuff and a separate immunity; enchanted ranks never imitate ordinary levels', () => {
  const rows = [...ranks(93869, 'Blighted Sprout', 5, 1, true), ...ranks(93870, 'Blighted Sprout', 5, 1, true),
    ...ranks(93997, 'Aftershock - Blighted Sprout', 1, 1)]
  const graph = effectGraph([...rows, { ...rows[0]!, level: 101, enchanted: true }], 'scryde-x-2027')
  assert.deepEqual(graph.from(93869).map(link => link.kind).sort(), ['debuff', 'immunity'])
  assert.deepEqual(graph.to(93997).map(link => link.from), [93869])
})
