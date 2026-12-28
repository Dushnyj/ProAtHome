import assert from 'node:assert/strict'
import test from 'node:test'
import { demoMarker } from '../src/marker/index.ts'
import { markerSide, pixelBytes } from '../src/marker/profile.ts'
import { paintMarker } from '../src/marker/render.ts'
import { markerDefaults, markerParts, markerPresets, type MarkerPart, type MarkerSettings } from '../src/marker/settings.ts'

function image(bytes: Uint8Array, part: MarkerPart) {
  let offset = 0
  for (const key of markerParts) {
    const length = markerSide(key) ** 2 * 4
    if (key === part) return bytes.subarray(offset, offset + length)
    offset += length
  }
  throw Error('Missing layer: ' + part)
}

function light(pixels: Uint8Array) {
  let red = 0, green = 0, blue = 0, transparent = 0
  for (let i = 0; i < pixels.length; i += 4) {
    red += pixels[i]!
    green += pixels[i + 1]!
    blue += pixels[i + 2]!
    if (pixels[i + 3] !== 255) transparent++
  }
  assert.equal(transparent, 0, 'Zero light is opaque black in an additive DXT1 sprite')
  return { red, green, blue, sum: red + green + blue }
}

const stock = demoMarker(null)
const orbit: MarkerSettings = { ...markerDefaults, preset: 'orbit' }

test('Movement marker: pristine preview and cached presets never share mutable output', () => {
  assert.equal(stock.length, pixelBytes)
  const copy = demoMarker(markerDefaults)
  assert.deepEqual(copy, stock)
  copy.fill(0xff)
  assert.deepEqual(demoMarker(null), stock)
  const custom = demoMarker(orbit)
  const saved = custom.slice()
  custom.fill(0)
  assert.deepEqual(demoMarker(orbit), saved)
  for (const part of markerParts) {
    assert(light(image(stock, part)).sum > 0)
    assert(light(image(saved, part)).sum > 0)
  }
})

test('All marker presets have distinct ornaments independent of palette, with centered additive light', () => {
  const size = 128
  const blank = new Uint8Array(size ** 2 * 4)
  const masks: Buffer[] = []
  for (const preset of markerPresets) {
    if (preset === 'standard') continue
    const style = { ...markerDefaults, preset, colors: { ...markerDefaults.colors, ring: '#FFFFFF' } }
    const ring = paintMarker('ring', style, size, blank)
    const shape = Buffer.alloc(size ** 2)
    let weight = 0, x = 0, y = 0
    for (let i = 0; i < shape.length; i++) {
      const value = ring[i * 4]!
      const u = i % size, v = Math.floor(i / size)
      shape[i] = Number(value > 48)
      weight += value
      x += value * (u + .5)
      y += value * (v + .5)
      if (!u || !v || u === size - 1 || v === size - 1) assert.equal(value, 0, preset + ': clipped rim')
    }
    assert(weight > 0 && Math.abs(x / weight - size / 2) < 1 && Math.abs(y / weight - size / 2) < 1, preset)
    assert(!masks.some(other => other.equals(shape)), preset + ': identical ring geometry')
    masks.push(shape)
  }
  assert.equal(masks.length, markerPresets.length - 1)
  assert(blank.every(v => !v))
})

test('second-row designs have distinct masks on every layer and stay inside the sprite at maximum scale', () => {
  const row = markerPresets.slice(8)
  assert.equal(row.length, 8)
  for (const part of markerParts) {
    const side = markerSide(part)
    const blank = new Uint8Array(side ** 2 * 4)
    const masks: Buffer[] = []
    for (const preset of row) {
      const style = { ...markerDefaults, size: 110, preset, colors: { ...markerDefaults.colors, [part]: '#FFFFFF' } }
      const pixels = paintMarker(part, style, side, blank)
      const mask = Buffer.alloc(side ** 2)
      for (let i = 0; i < mask.length; i++) {
        mask[i] = Number(pixels[4 * i]! >= 64)
        const x = i % side, y = Math.floor(i / side)
        if (x === 0 || y === 0 || x === side - 1 || y === side - 1)
          assert.equal(mask[i], 0, preset + ': clipped ' + part)
      }
      assert(mask.includes(1), preset + ': missing ' + part)
      assert(!masks.some(other => other.equals(mask)), preset + ': repeated ' + part)
      masks.push(mask)
    }
  }
})

test('Rendering a small draft does not poison the native-size field cache or vice versa', () => {
  const render = (side: number, style: MarkerSettings) => paintMarker('ring', style, side, new Uint8Array(side ** 2 * 4))
  render(128, { ...orbit, preset: 'compass' })
  const small = render(128, orbit)
  const full = render(512, orbit)
  render(512, { ...orbit, preset: 'compass' })
  const reference = render(512, orbit)
  assert(Buffer.from(full).equals(reference), 'Full resolution reused a 128px preview field')
  assert(Buffer.from(render(128, orbit)).equals(small), 'Draft reused a 512px field')
})

test('Marker: one custom ink or one disabled component never changes its neighbors after DXT1', () => {
  for (const part of markerParts) {
    const recolored = demoMarker({ ...markerDefaults, colors: { ...markerDefaults.colors, [part]: '#FF0000' } })
    const hidden = demoMarker({ ...markerDefaults, visible: { ...markerDefaults.visible, [part]: false } })
    const c = light(image(recolored, part))
    assert(c.red > c.green && c.red > c.blue, 'Red ink: ' + part)
    assert.equal(light(image(hidden, part)).sum, 0, part)
    for (const other of markerParts) if (part !== other) {
      const original = image(stock, other)
      assert.deepEqual(image(recolored, other), original, part + ' ink affected ' + other)
      assert.deepEqual(image(hidden, other), original, part + ' visibility affected ' + other)
    }
  }
})

test('Marker: wave and flash intensity are independent; size and gain change actual encoded pixels', () => {
  const ref = demoMarker(orbit)
  for (const key of ['glow', 'flash'] as const) {
    const off = demoMarker({ ...orbit, [key]: 0 })
    assert.equal(light(image(off, key)).sum, 0, key)
    for (const other of markerParts) if (other !== key) assert.deepEqual(image(off, other), image(ref, other))
  }
  const dim = demoMarker({ ...orbit, brightness: 45 })
  for (const part of markerParts) {
    const reduced = light(image(dim, part)).sum
    assert(reduced > 0 && reduced < light(image(ref, part)).sum, part)
  }
  assert.equal(light(demoMarker({ ...orbit, brightness: 0 })).sum, 0)
  const small = image(demoMarker({ ...orbit, size: 60 }), 'ring')
  const side = markerSide('ring')
  assert(light(small).sum > 0)
  for (let i = 0; i < side ** 2; i++) {
    const u = i % side, v = Math.floor(i / side)
    if (u > side * .17 && v > side * .17 && u < side * .83 && v < side * .83) continue
    const k = i * 4
    assert.equal(small[k]! | small[k + 1]! | small[k + 2]!, 0, 'Residual full-size ring')
  }
  assert.deepEqual(demoMarker(orbit), ref)
})
