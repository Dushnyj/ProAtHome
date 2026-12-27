import assert from 'node:assert/strict'
import test from 'node:test'
import { current, fresh } from '../src/sets/index.ts'
import { layers, layerKey, wantsMacros } from '../src/theme/plan.ts'
import { decodeMacro, macroNative, macroPreview, macroStock } from '../src/macro-icons/render.ts'
import { macroBytes, macroCount } from '../src/macro-icons/profile.ts'
import { parseMacros } from '../src/macro-icons/settings.ts'

test('Macro portraits: all native BC1 reset payloads are distinct and decode in numbered order', () => {
  assert.equal(macroStock.length, 114)
  const distinct = new Set<string>()
  for (const [i, rgba] of macroStock.entries()) {
    const raw = macroNative(i + 1, null)
    assert.equal(raw.length, macroBytes)
    distinct.add(Buffer.from(raw).toString('base64'))
    assert.equal(rgba.length, 4096)
    assert.deepEqual(decodeMacro(raw), rgba)
    const destination = (i + 1) % macroCount + 1
    assert.deepEqual(macroNative(destination, Buffer.from(rgba).toString('base64')), raw, 'a stock donor keeps its BC1')
    assert.deepEqual(macroPreview(rgba.slice()), rgba)
    raw.fill(0)
    assert.deepEqual(decodeMacro(macroNative(i + 1, null)), rgba, 'reset does not expose a mutable stock view')
  }
  assert.equal(distinct.size, macroCount)
  for (const wrong of [0, -1, 115, NaN, 1.5]) assert.throws(() => macroNative(wrong, null))
})

test('Macro preview: transparent BC1 selectors, alpha cut-off and slot independence', () => {
  const rgba = new Uint8Array(4096)
  assert(!macroPreview(rgba).some(Boolean))
  for (let i = 0; i < rgba.length; i += 4) {
    rgba.set([249, 47, 112, i % 16 ? 127 : 128], i)
  }
  const copy = rgba.slice()
  const preview = macroPreview(rgba)
  const image = Buffer.from(rgba).toString('base64')
  assert.deepEqual(decodeMacro(macroNative(1, image)), preview)
  assert.deepEqual(decodeMacro(macroNative(114, image)), preview)
  assert.deepEqual(rgba, copy)
  for (let i = 0; i < rgba.length; i += 4) assert.equal(preview[i + 3], i % 16 ? 0 : 255)
  const edited = macroStock[0]!.slice()
  edited[3] = 0 // same two interior pixels as a donor, different actual image
  assert.equal(macroPreview(edited)[3], 0)
  assert.equal(macroStock[0]![3], 255)
  assert.throws(() => macroPreview(rgba.subarray(4)))
})

test('Composition: only active slots on patch belong to the macro layer, design metadata is not an edit', () => {
  const start = current(fresh())
  const empty = { gauges: null, theme: null }
  const image = Buffer.alloc(4096, 48).toString('base64')
  const macros = parseMacros({ slots: [{ slot: 2, image }, { slot: 1, image: null }] })
  const enabled = { ...start, macrosEnabled: true, macros }
  assert(!wantsMacros({ ...start, macrosEnabled: true }))
  assert(!wantsMacros({ ...start, macros }))
  assert(wantsMacros(enabled))
  assert.deepEqual(layers('vitality', { ...start, macros }, false), empty)
  assert.deepEqual(layers('bars', enabled, false), empty)
  const plan = layers('vitality', enabled, false, undefined, undefined, [true, false])
  assert.deepEqual(plan, { ...empty, macros: { slots: [{ slot: 2, image }] } })
  const custom = layers('vitality', enabled, true, undefined, undefined, [false, true])
  assert.deepEqual(custom, { ...empty, macros })
  assert.notEqual(layerKey('vitality', custom), layerKey('vitality', plan))
  assert.equal(layerKey('bars', custom), layerKey('bars', empty))
  assert.notEqual(layerKey('vitality', custom), layerKey('vitality', empty))
  assert.equal(layerKey('vitality', plan), layerKey('vitality', { ...empty, macros: { slots: [
    { slot: 2, image, design: { base: image, frame: 'line', frameWidth: 1, frameColor: '#223355',
      text: '1', textColor: '#FFFFFF', textSize: 10, position: 'br', outline: true, plate: 0,
      plateColor: '#14131E', background: '#1C1D31', opacity: 0, scale: 100, tintColor: '#BBA2FF', tint: 0 } },
  ] } }))
})
