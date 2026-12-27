import assert from 'node:assert/strict'
import test from 'node:test'
import { demoTarget } from '../src/targets/index.ts'
import { designs, states, targetDefaults, type Indicator, type State, type TargetSymbol } from '../src/targets/settings.ts'

const sample = (state: State, symbol: TargetSymbol, changes: Partial<Indicator> = {}) =>
  demoTarget({ ...targetDefaults, [state]: { ...targetDefaults[state], symbol, ...changes } }, state)
const alpha = (data: Uint8Array) => data.filter((_, i) => i % 4 === 3)
const inside = (data: Uint8Array) => {
  const values = alpha(data)
  assert(values.some(a => a > 0))
  values.forEach((value, i) => {
    if (i % 32 < 1 || i % 32 > 16 || (i >> 5) < 1 || (i >> 5) > 16) assert.equal(value, 0)
  })
}

test('ten legible silhouettes share geometry across all three states, but not their palette', () => {
  assert.equal(designs.length, 10)
  const shapes = new Set<string>()
  for (const symbol of designs) {
    const normal = sample('normal', symbol)
    assert(alpha(normal).filter(a => a > 180).length > 32)
    // Pixel art must land on the nameplate grid without a blurry fringe.
    assert(alpha(normal).every(a => a === 255 || a === 0))
    shapes.add(alpha(normal).join(':'))
    for (const state of states) {
      const current = sample(state, symbol)
      inside(current)
      assert.deepEqual(alpha(current), alpha(normal))
      if (state !== 'normal') assert.notDeepEqual(current, normal)
      assert.deepEqual(sample(state, symbol, { color: '#09F7D6' }), sample('normal', symbol, { color: '#09F7D6' }))
      assert.notDeepEqual(sample(state, symbol, { color: '#09F7D6' }), current)
      for (const size of [6, 11, 16]) {
        inside(sample(state, symbol, { size, stroke: 2, opacity: 65 }))
      }
    }
  }
  assert.equal(shapes.size, designs.length)
})

test('custom white mask takes color, effects use the contour and preserve a visible core', () => {
  const mask = new Uint8Array(4096)
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    if (Math.abs(x + y - 31) < 7) mask.fill(255, 4 * (y * 32 + x), 4 * (y * 32 + x + 1))
  }
  const custom = btoa(String.fromCharCode(...mask))
  const colored = sample('normal', 'custom', { custom, color: '#33FF00' })
  const c = 4 * (8 * 32 + 9)
  assert(colored[c + 1]! > 200 && colored[c]! < 110, 'a solid white source must be tintable')
  assert.equal(colored[4 * (1 * 32 + 1) + 3], 0)
  const bordered = sample('normal', 'custom', { custom, stroke: 1, strokeColor: '#4411DD' })
  inside(bordered)
  assert.equal(bordered[4 * (1 * 32 + 1) + 3], 0, 'no boxed halo')
  assert(alpha(bordered).some(a => a > 0 && a < 220))
  assert(alpha(bordered).some(a => a === 255))
})

test('stroke surrounds the icon without filling the whole tile or moving the center', () => {
  const full = sample('normal', 'standard')
  for (const stroke of [1, 2]) {
    const bordered = sample('normal', 'standard', { stroke, strokeColor: '#00FF7F' })
    assert.notDeepEqual(full, bordered)
    assert(alpha(bordered).some(a => a > 0 && a < 240))
    assert(bordered[(8 * 32 + 8) * 4 + 3]! > 240)
  }
})
