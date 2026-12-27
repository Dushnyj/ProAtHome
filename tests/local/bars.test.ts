import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openUtx } from 'utx-engine'
import { demoBars, openBars } from '../../src/bars/index.ts'
import { filename, fileSize, readBars, strips } from '../../src/bars/profile.ts'
import { barDefaults, barsDefaults, groups, stats } from '../../src/bars/settings.ts'
import { readBarSkin } from '../../tools/studio/bar-skin.ts'

const path = 'fixtures/local/Scryde/SysTextures/' + filename
const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')

test('L2UI_CT1: all 12 individual round trips touch only the three selected RGBA8 slices', async () => {
  const source = await readFile(path), hash = digest(source)
  const pkg = openUtx(filename, source)
  const engine = openBars(source)
  assert.equal(source.length, fileSize)
  assert.equal(engine.standard, true)
  assert.equal(strips.length, 36)
  assert.deepEqual(readBars(pkg), demoBars(null))
  const original = readBarSkin(pkg)
  assert.equal(original.tracks.length, 5760)
  assert.equal(original.numbers.length, 256 * 16 * 4)
  assert.equal(original.window.length, 32 * 16 * 4)
  for (const group of groups) for (const stat of stats[group]) {
    const chosen = strips.filter(t => t.group === group && t.stat === stat)
    const ranges = chosen.map(t => pkg.texture(t.path).levels[0]!).sort((a, b) => a.offset - b.offset)
    assert.equal(ranges.length, 3)
    const settings = { ...barsDefaults, linked: { party: false, compact: false, pet: false },
      [group]: { ...barsDefaults[group], [stat]: { ...barDefaults, color: '#67EDD8', brightness: 105, opacity: 73 } } }
    const result = await engine.build(settings)
    const bytes = Buffer.from(result.buffer, result.byteOffset, result.byteLength)
    assert.equal(bytes.length, source.length)
    let end = 0
    for (const { offset, length } of ranges) {
      assert(source.subarray(end, offset).equals(bytes.subarray(end, offset)))
      end = offset + length
      assert(!source.subarray(offset, end).equals(bytes.subarray(offset, end)))
    }
    assert(source.subarray(end).equals(bytes.subarray(end)))
    const reopened = openUtx(filename, bytes)
    assert.deepEqual(readBars(reopened), engine.preview(settings))
    assert.deepEqual(readBarSkin(reopened), original)
  }
  assert.equal(digest(source), hash)
})

test('L2UI_CT1: new edits replace prior paint; stock restores all 36 levels without changing a third-party skin', async () => {
  const source = await readFile(path)
  const first = openBars(source)
  const tinted = structuredClone(barsDefaults)
  for (const stat of stats.main) tinted.main[stat] = { color: '#752DCE', flat: true, brightness: 72, opacity: 62 }
  const bytes = await first.build(tinted)
  const second = openBars(bytes)
  assert.equal(second.standard, false)
  assert.deepEqual(second.preview(null), first.preview(tinted))
  const next = structuredClone(barsDefaults)
  next.linked.pet = false
  next.main.hp.color = '#23AABF'
  next.pet.mp.opacity = 0
  const expected = digest(await first.build(next))
  assert.equal(digest(await second.build(next)), expected)
  assert.equal(digest(await second.build(barsDefaults)), digest(source))
  assert.equal(digest(await readFile(path)), digest(source))
})
