import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults, demoPreview, fittedSize, openCooldown, parseSettings, type Settings } from '../src/cooldown/index.ts'
import { fixture } from './fixture.ts'

const raw = (changes: Partial<Settings>, frame = 90) => demoPreview({ ...defaults, ...changes }, frame)
const text: Partial<Settings> = { style: 'none', shadeOpacity: 0, stroke: false, numbers: 'remaining', percent: true }
const alpha = (frame: Uint8Array, x: number, y: number) => frame[(y * 32 + x) * 4 + 3]!

test('default cooldown is the standard sector and readiness, without numbers', () => {
  assert.equal(defaults.style, 'radial')
  assert.equal(defaults.numbers, 'none')
  assert.equal(defaults.finish, 'original')
  assert.equal(defaults.shadeColor, '#000000')
  assert.equal(defaults.shadeOpacity, 73)
  assert.equal(defaults.fade, false)
  for (const n of [0, 144, 359, 360, 368]) assert.deepEqual(demoPreview(defaults, n), demoPreview(null, n))
})

test('cooldown schema is closed; tampered imports are never silently coerced', () => {
  assert.deepEqual(parseSettings(JSON.parse(JSON.stringify(defaults))), defaults)
  assert.equal(parseSettings({ ...defaults, shadeColor: '#aabbcc' }).shadeColor, '#AABBCC')
  for (const bad of [null, [], {}, false, { ...defaults, foo: 3 }, { ...defaults, numbers: '42' },
    { ...defaults, nearReady: 1 }, { ...defaults, fontSize: NaN }, { ...defaults, thickness: 1.5 },
    { ...defaults, inset: -1 }, { ...defaults, intensity: 101 }, { ...defaults, shadeOpacity: '50' },
    { ...defaults, textColor: '#abc' }, { ...defaults, strokeColor: '#12345678' },
    { ...defaults, horizonDirection: 'horizontal' }, { ...defaults, shutterDirection: 'up' },
    { ...defaults, lineWidth: 0 }, { ...defaults, lineWidth: 4 }, { ...defaults, lineWidth: 1.5 },
    { ...defaults, lineColor: '#FF' }, { ...defaults, lineGlow: 1 }]) {
    assert.throws(() => parseSettings(bad))
  }
  for (const frame of [-1, 0.1, NaN, 369]) assert.throws(() => demoPreview(defaults, frame))
  assert.throws(() => openCooldown(fixture().bytes))
})

test('elapsed never reaches 100 and remaining never reaches 0 until ready', () => {
  const count = (frame: number, numbers: Settings['numbers']) => raw({ ...text, numbers }, frame)
  assert.deepEqual(count(0, 'remaining'), count(3, 'remaining'))
  assert.notDeepEqual(count(3, 'remaining'), count(4, 'remaining'))
  assert.deepEqual(count(359, 'remaining'), count(4, 'elapsed'))
  assert.deepEqual(count(359, 'elapsed'), count(4, 'remaining'))
  assert.deepEqual(count(180, 'remaining'), count(180, 'elapsed'))
  assert.equal(count(0, 'none').some(Boolean), false)
  assert.notDeepEqual(count(0, 'remaining'), raw({ ...text, percent: false }, 0))
  assert.notDeepEqual(raw({ ...text, stroke: true }), raw({ ...text, stroke: true, shadow: true }))
})

test('percentage, stroke and shadow fit in all four corners at the largest requested size', () => {
  const large = { ...defaults, ...text, fontSize: 14, inset: 4, stroke: true, shadow: true }
  assert(fittedSize(large) < large.fontSize)
  for (const position of ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'] as const) {
    const preview = raw({ ...large, position }, 0)
    assert.equal(preview.length, 4096)
    const coordinates = []
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      if (!alpha(preview, x, y)) continue
      coordinates.push([x, y])
      if (position !== 'center') assert(x >= 4 && y >= 4 && x < 28 && y < 28)
      if (position.startsWith('top')) assert(y < 16)
      if (position.startsWith('bottom')) assert(y >= 16)
    }
    assert(coordinates.length > 30)
  }
})

test('switching off only the indicator removes shading without muting digits or readiness', () => {
  const off = { ...defaults, style: 'none', numbers: 'elapsed', shadeOpacity: 100 } as const
  for (const frame of [0, 144, 359]) {
    assert.deepEqual(raw({ ...off, numbers: 'none' }, frame), new Uint8Array(4096))
    assert.deepEqual(raw(off, frame), raw({ ...off, shadeOpacity: 0 }, frame))
    assert(raw(off, frame).some(Boolean))
  }
  assert.deepEqual(raw(off, 362), raw(defaults, 362))
})

test('horizon reveals from the selected edge and advances within a single pixel', () => {
  const image = (horizonDirection: Settings['horizonDirection'], frame = 90) =>
    raw({ style: 'horizon', horizonDirection, shadeOpacity: 100, lineGlow: false }, frame)
  const up = image('up'), down = image('down'), right = image('right'), left = image('left')
  assert.equal(alpha(up, 16, 29), 0)
  assert.equal(alpha(up, 16, 18), 255)
  assert(alpha(up, 16, 24) > 0 && alpha(up, 16, 24) < 255)
  assert(alpha(up, 16, 24) > alpha(image('up', 91), 16, 24))
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const a = alpha(up, x, y)
    assert.equal(a, alpha(down, x, 31 - y))
    assert.equal(a, alpha(right, 31 - y, x))
    assert.equal(a, alpha(left, y, x))
  }
})

test('shutter opens symmetrically from the middle, including a constant-area diagonal wipe', () => {
  const image = (shutterDirection: Settings['shutterDirection']) =>
    raw({ style: 'shutter', shutterDirection, shadeOpacity: 100, lineGlow: false }, 180)
  const horizontal = image('horizontal'), vertical = image('vertical'), diagonal = image('diagonal')
  assert.equal(alpha(horizontal, 0, 15), 255)
  assert.equal(alpha(horizontal, 16, 0), 0)
  assert.equal(alpha(diagonal, 0, 31), 0)
  assert.equal(alpha(diagonal, 31, 31), 255)
  assert.equal(alpha(diagonal, 10, 10), 255)
  assert.equal(alpha(diagonal, 12, 12), 0)
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    assert.equal(alpha(horizontal, x, y), alpha(horizontal, 31 - x, y))
    assert.equal(alpha(horizontal, x, y), alpha(vertical, y, x))
    assert.equal(alpha(diagonal, x, y), alpha(diagonal, 31 - x, 31 - y))
  }
})

test('line styles start shaded, end clear and keep percentages and ready effects independent', () => {
  for (const style of ['horizon', 'shutter'] as const) {
    const s = { ...defaults, style, shadeColor: '#123456', shadeOpacity: 60, lineWidth: 3 }
    const start = raw(s, 0)
    for (let i = 0; i < start.length; i++) assert.equal(start[i], [18, 52, 86, 153][i % 4])
    assert.deepEqual(raw(s, 359), new Uint8Array(4096))
    assert.deepEqual(raw({ ...s, ...text, style }, 359), raw(text, 359))
    assert.deepEqual(raw({ ...s, finish: 'outline' }, 362), raw({ finish: 'outline' }, 362))
    assert(alpha(raw({ ...s, fade: true }), 0, 0) < alpha(raw(s), 0, 0))
    assert.deepEqual(raw(s), raw({ ...s, thickness: 4, direction: 'counterclockwise', outlineColor: '#FF0000' }))
  }
})

test('line width, halo and color change at 88% also work with transparent shading', () => {
  for (const style of ['horizon', 'shutter'] as const) {
    const s = { ...defaults, style, shadeOpacity: 0, lineColor: '#FF0000', nearColor: '#00FF00', lineGlow: false }
    const coverage = (frame: Uint8Array) => frame.reduce((a, v, i) => i % 4 === 3 ? a + v : a, 0)
    const thin = coverage(raw(s))
    assert(thin > 0)
    assert(coverage(raw({ ...s, lineGlow: true })) > thin)
    assert(Math.abs(coverage(raw({ ...s, lineWidth: 3 })) / thin - 3) < 0.02)
    const red = raw(s, 316), green = raw(s, 317)
    assert(red.some((v, i) => i % 4 === 0 && v === 255))
    assert(green.some((v, i) => i % 4 === 1 && v === 255))
    assert.deepEqual(red, raw({ ...s, nearReady: false }, 316))
    assert.notDeepEqual(green, raw({ ...s, nearReady: false }, 317))
  }
})

test('moving glow keeps a steady peak and constant light between texels', () => {
  for (const style of ['horizon', 'shutter'] as const) {
    const s = { ...defaults, style, shadeOpacity: 0, lineGlow: true }
    let first = 0
    for (let frame = 90; frame < 135; frame++) {
      const rgba = raw(s, frame)
      let light = 0, peak = 0
      for (let i = 3; i < rgba.length; i += 4) {
        light += rgba[i]!
        peak = Math.max(peak, rgba[i]!)
      }
      first ||= light
      assert.equal(peak, 255, 'dimmed at ' + style + '/' + frame)
      assert(Math.abs(light / first - 1) < 0.005)
    }
  }
})

test('clockwise sector, outline, fade, readiness and end effect are independent', () => {
  const radial = { ...defaults, style: 'radial', numbers: 'none', fade: false, shadeOpacity: 100 } as const
  assert.equal(alpha(raw(radial), 24, 8), 0)
  assert.equal(alpha(raw(radial), 8, 8), 255)
  assert.equal(alpha(raw({ ...radial, direction: 'counterclockwise' }), 8, 8), 0)
  assert(alpha(raw({ ...radial, fade: true }), 8, 8) < 255)
  const outline = { ...radial, style: 'outline', shadeOpacity: 0 } as const
  assert.equal(alpha(raw(outline), 15, 15), 0)
  assert.notDeepEqual(raw(outline), raw({ ...outline, direction: 'counterclockwise' }))
  assert.deepEqual(raw(outline), raw({ ...outline, nearReady: false }))
  assert.notDeepEqual(raw(outline, 340), raw({ ...outline, nearReady: false }, 340))
  assert.deepEqual(raw({ finish: 'original' }, 361), demoPreview(null, 361))
  assert.deepEqual(raw({ finish: 'none' }, 364), new Uint8Array(4096))
  for (const finish of ['outline', 'glow', 'flash'] as const) {
    assert(raw({ finish }, 362).some(Boolean))
    assert.notDeepEqual(raw({ finish }, 362), raw({ finish }, 368))
    assert.deepEqual(raw({ finish, intensity: 0 }, 362), new Uint8Array(4096))
  }
})
