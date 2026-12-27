import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openUtx } from 'utx-engine'
import { demoTarget, openTargets } from '../../src/targets/index.ts'
import { filename, fileSize, manifest, originalHash, paths } from '../../src/targets/profile.ts'
import { designs, states, targetDefaults, untouchedTargets, type TargetSettings } from '../../src/targets/settings.ts'

const path = 'fixtures/local/Scryde-stock/SysTextures/' + filename
const mixed: TargetSettings = {
  normal: { ...targetDefaults.normal, size: 12, stroke: 1, strokeColor: '#F04B4B', opacity: 80 },
  target: { ...targetDefaults.target, color: '#1CFFA9', size: 14 },
  attack: { ...targetDefaults.attack, visible: false },
}

test('all 30 native preset previews retain their pixel silhouettes after DXT5', async () => {
  const engine = openTargets(await readFile(path))
  for (const state of states) {
    const masks = new Set<string>()
    for (const symbol of designs) {
      const settings = { ...untouchedTargets, [state]: { ...targetDefaults[state], symbol } }
      const raw = demoTarget(settings, state)
      const preview = engine.preview(settings, state)
      const mask = preview.filter((_, i) => i % 4 === 3)
      assert.deepEqual(mask, raw.filter((_, i) => i % 4 === 3), state + ': ' + symbol)
      assert(mask.every(a => a === 255 || a === 0))
      masks.add(mask.join(':'))
    }
    assert.equal(masks.size, 10)
  }
})

test('all ten preset families round-trip each state independently over unrelated custom symbols', async () => {
  const foreign = Buffer.from(await openTargets(await readFile(path)).build(mixed))
  const structure = openUtx(filename, foreign)
  const other = structure.texture('Nwindow.Number').levels[0]!.offset
  foreign[other] = foreign[other]! ^ 1
  const engine = openTargets(foreign)
  assert(foreign.equals(await engine.build(untouchedTargets)))
  const mask = new Uint8Array(4096)
  for (let p = 0; p < 1024; p++) {
    if (Math.hypot((p % 32) - 16, (p >> 5) - 16) < 14) mask.fill(255, p * 4, p * 4 + 4)
  }
  const custom = btoa(String.fromCharCode(...mask))
  for (const state of states) {
    const { offset, length } = structure.texture(paths[state]).levels[0]!
    for (const symbol of [...designs, 'custom', 'standard'] as const) {
      const settings = { ...untouchedTargets, [state]: {
        ...targetDefaults[state], symbol, custom: symbol === 'custom' ? custom : null,
        color: '#67EAAF', size: 15, opacity: 85, stroke: 1, strokeColor: '#02223A',
      } }
      const result = Buffer.from(await engine.build(settings))
      const expected = engine.preview(settings, state)
      const reopened = openUtx(filename, result)
      assert.deepEqual(reopened.pixels(paths[state]).rgba, expected)
      assert.notDeepEqual(result.subarray(offset, offset + length), foreign.subarray(offset, offset + length))
      foreign.copy(result, offset, offset, offset + length)
      assert(foreign.equals(result), 'altered another texture: ' + state + ' / ' + symbol)
      for (let i = 0; i < 1024; i++) {
        const x = i % 32, y = i >> 5
        if (x < 1 || x > 15 || y < 1 || y > 15) assert.equal(expected[i * 4 + 3], 0, 'alpha leak ' + symbol)
      }
    }
  }
})

test('L2UI stock: native DXT5 bytes, pixels and editor preview round-trip all three states', async () => {
  const stock = await readFile(path)
  assert.equal(stock.length, fileSize)
  assert.equal(createHash('sha256').update(stock).digest('hex'), originalHash)
  const source = new Uint8Array(stock)
  const engine = openTargets(source)
  source.fill(0)
  assert(engine.standard)
  assert(stock.equals(await engine.build(targetDefaults)))
  const result = await engine.build(mixed)
  assert(!stock.equals(result))
  assert.deepEqual(await engine.build(mixed), result)
  const opened = openUtx(filename, result)
  const original = openUtx(filename, stock)
  const reopened = openTargets(result)
  assert(!reopened.standard)
  for (const state of states) {
    const expected = original.pixels(paths[state]).rgba
    assert.deepEqual(demoTarget(null, state), expected)
    assert.deepEqual(engine.preview(null, state), expected)
    assert.deepEqual(engine.preview(targetDefaults, state), expected)
    const actual = opened.pixels(paths[state]).rgba
    assert.notDeepEqual(actual, expected)
    assert.deepEqual(actual, engine.preview(mixed, state))
    assert.deepEqual(actual, reopened.preview(null, state))
    for (let i = 0; i < 1024; i++) {
      const x = i % 32, y = i >> 5
      if (state === 'attack' || x < 1 || x > 16 || y < 1 || y > 16) assert.equal(actual[i * 4 + 3], 0)
    }
  }
  assert(stock.equals(await reopened.build(targetDefaults)))
  assert.deepEqual(await reopened.build(mixed), result)
  assert(stock.equals(await readFile(path)))
})

test('L2UI: incoming mods cannot bleed through, unmodified emblems and unrelated data stay byte-identical', async () => {
  const stock = await readFile(path)
  const pkg = openUtx(filename, stock)
  const levels = manifest(pkg).map(t => t.levels[0]!)
  assert.equal(levels.length, 3)
  const other = pkg.texture('Nwindow.Number').levels[0]!.offset
  const prior = Buffer.from(stock)
  for (const { offset, length } of levels) prior.fill(0x33, offset, offset + length)
  prior[other] = prior[other]! ^ 1
  const incoming = Buffer.from(prior)
  const engine = openTargets(prior)
  assert(!engine.standard)
  const baseline = Buffer.from(stock)
  baseline[other] = prior[other]!
  assert(baseline.equals(await engine.build(targetDefaults)))
  for (const state of states) {
    const single = { ...targetDefaults, [state]: mixed[state] }
    const result = Buffer.from(await engine.build(single))
    const { offset, length } = pkg.texture(paths[state]).levels[0]!
    assert(!baseline.subarray(offset, offset + length).equals(result.subarray(offset, offset + length)))
    baseline.copy(result, offset, offset, offset + length)
    assert(result.equals(baseline), 'unexpected edit outside ' + paths[state])
    assert.deepEqual(engine.preview(single, state), openTargets(stock).preview(single, state))
  }
  assert(incoming.equals(prior))
  assert.throws(() => openTargets(stock.subarray(0, 100)))
  assert.throws(() => engine.preview(null, 'not-a-state' as never))
  await assert.rejects(engine.build({ ...mixed, attack: { ...mixed.attack, opacity: 200 } }))
})
