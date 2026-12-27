import assert from 'node:assert/strict'
import test from 'node:test'
import { openUtx } from 'utx-engine'
import { skillDatabase } from '../../src/skills/index.ts'
import { buildTalentIcons } from '../../src/skill-icons/talent.ts'
import { skillInputs } from '../../tools/skill-inputs.ts'

test('ScrydeIcon: only selected talent exports change, including an explicitly approved shared pair', async () => {
  const inputs = skillInputs()
  const file = 'ScrydeIcon.utx'
  const bytes = (await inputs.load([file], 'SysTextures')).get(file)!
  const original = Buffer.from(bytes)
  const source = openUtx(file, bytes)
  const db = skillDatabase('scryde-x-2027')
  function art(seed: number) {
    return { width: 64, height: 64, rgba: Uint8Array.from({ length: 64 * 64 * 4 }, (_, i) => (i * 13 + seed) % 256) }
  }
  const requested = [
    { cardId: 57, image: art(1) },
    { cardId: 2, image: art(2), allowShared: true },
    { cardId: 102, image: art(2), allowShared: true },
    { cardId: 345, image: art(3) },
  ]
  const output = buildTalentIcons(db, bytes, requested)
  assert(original.equals(bytes))
  const after = openUtx(file, output.bytes)
  assert.deepEqual(after.textures, source.textures)
  assert.equal(output.changes.length, 3)
  const expected = new Map([
    ['Talent_Window.TalentIcon_93491', art(1)],
    ['Talent_Window.TalentIcon_93333', art(2)],
    ['Talent_Window.TalentIcon_93994', art(3)],
  ])
  assert.deepEqual(new Set(output.changes.map(c => c.path)), new Set(expected.keys()))
  const ranges = []
  let checked = 0
  for (const texture of source.textures) {
    if (!/^Talent_Window\.TalentIcon_\d+$/i.test(texture.path)) continue
    const replacement = expected.get(texture.path)
    if (replacement) ranges.push(texture.levels[0]!)
    for (let level = 0; level < texture.levels.length; level++) {
      assert.deepEqual(after.pixels(texture.path, level), replacement ?? source.pixels(texture.path, level))
      checked++
    }
  }
  assert.equal(checked, 301)
  assert.equal(ranges.length, expected.size)
  // Includes all non-talent exports, metadata, unused regions and envelope.
  let start = 0
  for (const { offset, length } of ranges.sort((a, b) => a.offset - b.offset)) {
    assert(original.subarray(start, offset).equals(output.bytes.subarray(start, offset)))
    start = offset + length
  }
  assert(original.subarray(start).equals(output.bytes.subarray(start)))
  const repeated = buildTalentIcons(db, output.bytes, requested)
  assert.deepEqual(repeated.changes, [])
  assert.deepEqual(repeated.bytes, output.bytes)
  const restored = buildTalentIcons(db, output.bytes, requested.map(change => ({
    ...change, image: source.pixels(output.changes.find(row => row.cardIds.includes(change.cardId))!.path),
  })))
  assert(original.equals(restored.bytes))
  await inputs.verify()
})
