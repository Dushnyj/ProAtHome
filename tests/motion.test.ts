import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults, demoPreview } from '../src/cooldown/index.ts'
import { interpolate } from '../tools/studio/motion.ts'

test('transparent source pixels cannot dim or tint the interpolated line', () => {
  const a = Uint8Array.of(0, 255, 0, 0, 255, 0, 0, 255)
  const b = Uint8Array.of(0, 0, 255, 255, 0, 0, 255, 85)
  const out = new Uint8ClampedArray(a.length)
  interpolate(out, a, b, defaults, 1, 0.5)
  assert.deepEqual([...out], [0, 0, 255, 128, 191, 0, 64, 170])
})

test('intermediate animation moves the line but never crossfades two percentage labels', () => {
  const settings = { ...defaults, style: 'horizon', numbers: 'remaining', percent: true, shadow: true } as const
  const a = demoPreview(settings, 3), b = demoPreview(settings, 4)
  const out = new Uint8ClampedArray(a.length)
  const digits = { ...settings, style: 'none' } as const
  const before = demoPreview(digits, 3), after = demoPreview(digits, 4)
  assert.notDeepEqual(before, after)
  interpolate(out, a, b, settings, 3, 0.5)
  let changed = 0
  for (let i = 0; i < a.length; i += 4) {
    if (before[i + 3] || after[i + 3]) {
      for (let c = i; c < i + 4; c++) assert.equal(out[c], a[c])
    } else if (out[i + 3] !== a[i + 3]) changed++
  }
  assert(changed > 0)
})
