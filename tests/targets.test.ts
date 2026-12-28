import assert from 'node:assert/strict'
import test from 'node:test'
import { openUtx } from 'utx-engine'
import { gamePackage } from './fixture.ts'
import { demoTarget, openTargets } from '../src/targets/index.ts'
import { filename, paths } from '../src/targets/profile.ts'
import { parseTargets, standardTargets, states, targetDefaults, untouchedTargets, type Indicator } from '../src/targets/settings.ts'

test('target replacement follows the selected DXT5 level even when a new export moves all indicators', async () => {
  const image = { width: 32, height: 32, rgba: new Uint8Array(32 * 32 * 4).fill(255) }
  const icons = states.map(state => ({ path: paths[state], format: 'DXT5' as const, image }))
  const input = gamePackage(filename, [{ path: 'Misc.Extra', format: 'RGBA8', image }, ...icons.reverse()])
  const opened = openTargets(input)
  const settings = { ...untouchedTargets, normal: { ...targetDefaults.normal, color: '#55FF00' } }
  const result = await opened.build(settings)
  const { offset, length } = openUtx(filename, input).texture(paths.normal).levels[0]!
  assert.equal(input.length, result.length)
  assert.notDeepEqual(input, result)
  assert.deepEqual(result.subarray(0, offset), input.subarray(0, offset))
  assert.deepEqual(result.subarray(offset + length), input.subarray(offset + length))
  assert.deepEqual(openTargets(result).preview(null, 'normal'), opened.preview(settings, 'normal'))
  assert.throws(() => openTargets(gamePackage(filename, icons.slice(1))), /Nwindow/)
  assert.throws(() => openTargets(gamePackage(filename, [{ ...icons[0]!, mips: 2 }, ...icons.slice(1)])), /Nwindow/)
})

test('target settings are independent, strict, and use stock colors by default', () => {
  const clean = parseTargets(JSON.parse(JSON.stringify(targetDefaults)))
  assert.deepEqual(states, ['normal', 'target', 'attack'])
  assert(standardTargets(clean))
  for (const state of states) {
    assert.equal(clean[state].color, null)
    assert.equal(clean[state].size, 16)
    assert.equal(clean[state].opacity, 100)
    assert.equal(clean[state].visible, true)
    const styled = parseTargets({ ...clean, [state]: { ...clean[state], color: '#aabbcc' } })
    assert.equal(styled[state].color, '#AABBCC')
    assert(!standardTargets(styled))
    for (const other of states) if (other !== state) assert.deepEqual(styled[other], clean[other])
  }
  assert(standardTargets({ ...clean, normal: { ...clean.normal, strokeColor: '#112233' } }))
  for (const invalid of [null, [], {}, 0, { ...clean, name: 'user' }, { ...clean, attack: null }]) {
    assert.throws(() => parseTargets(invalid))
  }
  for (const patch of [{ color: 'red' }, { color: '#FFFF' }, { visible: 1 }, { stroke: true },
    { size: 5 }, { size: 17 }, { size: 8.5 }, { glow: NaN }, { glow: 101 }, { opacity: -1 }, { opacity: '1' },
    { stroke: 3 }, { strokeColor: null }, { path: 'Nwindow.Target' }]) {
    assert.throws(() => parseTargets({ ...clean, target: { ...clean.target, ...patch } }))
  }
  for (const key of Object.keys(clean.attack) as (keyof Indicator)[]) {
    const partial: Partial<Indicator> = { ...clean.attack }
    delete partial[key]
    assert.throws(() => parseTargets({ ...clean, attack: partial }))
  }
})

const image = (change: Partial<Indicator>) =>
  demoTarget({ ...targetDefaults, normal: { ...targetDefaults.normal, ...change } }, 'normal')
const active = (rgba: Uint8Array) =>
  Array.from({ length: 1024 }, (_, i) => i).filter(p => rgba[p * 4 + 3])

test('only clean stock emblems are used; each adjustment affects the raster', () => {
  for (const state of states) {
    const stock = demoTarget(null, state)
    assert.deepEqual(demoTarget(targetDefaults, state), stock)
    stock.fill(0)
    assert(active(demoTarget(null, state)).length > 100)
  }
  const normal = image({})
  assert.notDeepEqual(normal, demoTarget(null, 'target'))
  assert.equal(active(image({ visible: false })).length, 0)
  assert.equal(active(image({ opacity: 0, stroke: 2 })).length, 0)
  const half = image({ opacity: 50 })
  for (const p of active(normal)) assert.equal(half[4 * p + 3], 128)
  const green = image({ color: '#00FF00' })
  assert(active(green).filter(p => green[4 * p + 1]! > green[4 * p]!).length > 100)
  assert(new Set(active(green).map(p => green[4 * p + 1])).size > 10, 'tint must retain shading')
  assert.deepEqual(image({ strokeColor: '#123456' }), normal)
  assert.notDeepEqual(image({ stroke: 1 }), image({ stroke: 2 }))
  assert.notDeepEqual(image({ stroke: 1 }), image({ stroke: 1, strokeColor: '#FF0000' }))
  assert.throws(() => demoTarget(null, 'other' as never))
})

test('all ornament combinations stay inside the selected footprint in the upper-left 16 px', () => {
  for (let size = 6; size <= 16; size++) for (const stroke of [0, 1, 2]) {
    const pixels = active(image({ size, stroke }))
    const first = 1 + Math.floor((16 - size) / 2)
    assert(pixels.length > 0)
    for (const axis of [pixels.map(p => p % 32), pixels.map(p => p >> 5)]) {
      assert.equal(Math.min(...axis), first)
      assert.equal(Math.max(...axis), first + size - 1)
    }
  }
})

test('target settings no longer contain the deprecated glow parameter', () => {
  for (const state of states) assert(!('glow' in targetDefaults[state]))
})
