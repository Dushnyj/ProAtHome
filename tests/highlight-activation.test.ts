import assert from 'node:assert/strict'
import test from 'node:test'
import { activationDefaults, activationDesigns, renderActivation } from '../src/highlight/activation.ts'

function energy(bytes: Uint8Array) {
  let total = 0
  for (let i = 3; i < bytes.length; i += 4) total += bytes[i]!
  return total / 255
}

function checkCanvas(bytes: Uint8Array) {
  assert.equal(bytes.length, 64 * 64 * 4)
  for (let y = 0, i = 0; y < 64; y++) for (let x = 0; x < 64; x++, i += 4) {
    const icon = x >= 19 && x < 45 && y >= 19 && y < 45
    if (icon || !x || !y || x === 63 || y === 63 || !bytes[i + 3]) {
      assert.equal(bytes[i]! | bytes[i + 1]! | bytes[i + 2]! | bytes[i + 3]!, 0)
    }
  }
}

test('Shot activation: transparent endpoints, visible but unoccluded slot, soft rise and decay', () => {
  const starts: Uint8Array[] = []
  for (const design of activationDesigns) {
    const style = activationDefaults(design)
    const frames = Array.from({ length: 10 }, (_, i) => renderActivation(style, i))
    const light = frames.map(energy)
    for (const frame of frames) checkCanvas(frame)
    assert.equal(light[0], 0)
    assert.equal(light[9], 0)
    assert(light.slice(1, 9).every(v => v > 0), design)
    assert(light[4]! > 150, design + ' has no clear specimen on frame four')
    // Stock shotactivate_06 has alpha coverage equal to 603 opaque pixels.
    // A restrained alternative must never be a larger opaque flash.
    assert(Math.max(...light) < 603, design + ' washes out the rest of the panel')
    const peak = light.indexOf(Math.max(...light))
    assert(peak === 4 || peak === 5, design)
    for (let i = 1; i < 10; i++) {
      const delta = light[i]! - light[i - 1]!
      assert(i <= peak ? delta > 0 : delta < 0, design + ' has a second pulse')
      assert(Math.abs(delta) < .45 * light[peak]!, design + ' has a brightness jump')
      assert.deepEqual(frames[i], renderActivation({ ...style, inward: !style.inward }, 9 - i))
    }
    const mask = frames[4]!.filter((_, i) => i % 4 === 3)
    for (const other of starts) assert.notDeepEqual(mask, other)
    starts.push(mask)
  }
})

test('Shot activation: ring travels, bevel remains close, reflection crosses the slot', () => {
  function moments(design: 'ring' | 'rim' | 'glint', frame: number) {
    const bytes = renderActivation(activationDefaults(design), frame)
    let total = 0, distance = 0, diagonal = 0
    for (let i = 0; i < 64 * 64; i++) {
      const x = i % 64 - 31.5, y = Math.floor(i / 64) - 31.5
      const a = bytes[4 * i + 3]!
      total += a
      distance += a * Math.hypot(x, y)
      diagonal += a * x * y
    }
    return { radius: distance / total, diagonal: diagonal / total }
  }
  const radii = Array.from({ length: 8 }, (_, i) => moments('ring', i + 1).radius)
  for (let i = 1; i < radii.length; i++) assert(radii[i]! > radii[i - 1]!)
  assert(radii[7]! - radii[0]! > 5)
  assert(Math.abs(moments('rim', 8).radius - moments('rim', 1).radius) < 2)
  assert(moments('glint', 2).diagonal > 40)
  assert(moments('glint', 7).diagonal < -40)
})

test('Shot activation: independent inks, opacity, size and line weight at native resolution', () => {
  for (const design of activationDesigns) {
    const settings = { ...activationDefaults(design), color: '#ff0000', accent: '#0000FF' }
    const full = renderActivation(settings, 4)
    const dim = renderActivation({ ...settings, opacity: 50 }, 4)
    let red = 0, blue = 0
    for (let i = 0; i < full.length; i += 4) {
      red += full[i]! * full[i + 3]!
      blue += full[i + 2]! * full[i + 3]!
      assert.equal(full[i + 1], 0)
      assert(Math.abs(dim[i + 3]! - full[i + 3]! / 2) <= .5)
    }
    assert(red > 0 && blue > 0, design)
    assert.equal(energy(renderActivation({ ...settings, opacity: 0 }, 4)), 0)
    const thin = renderActivation({ ...settings, thickness: 1, size: 50 }, 4)
    const wide = renderActivation({ ...settings, thickness: 3, size: 50 }, 4)
    const large = renderActivation({ ...settings, thickness: 3, size: 120 }, 4)
    checkCanvas(thin)
    checkCanvas(large)
    assert(energy(thin) < energy(wide), design)
    assert.notDeepEqual(wide, large)
    full.fill(0)
    assert(energy(renderActivation(settings, 4)) > 0)
  }
})

test('Shot activation rejects invalid clocks, colors and geometry', () => {
  const base = activationDefaults('ring')
  for (const frame of [NaN, -1, .5, 10]) assert.throws(() => renderActivation(base, frame), RangeError)
  for (const patch of [{ size: 49 }, { size: 121 }, { thickness: 0 }, { thickness: 4 },
    { color: '#fe0' }, { accent: 'red' }, { opacity: NaN }, { opacity: 101 }]) {
    assert.throws(() => renderActivation({ ...base, ...patch }, 4), RangeError)
  }
})
