import assert from 'node:assert/strict'
import test from 'node:test'
import { openUtx } from 'utx-engine'
import { gamePackage } from './fixture.ts'
import { demoBars, openBars } from '../src/bars/index.ts'
import { filename, frameBytes, heights, readBars, strips } from '../src/bars/profile.ts'
import { demoVitality, filename as patch, openVitality } from '../src/bars/vitality.ts'
import { vitalityTiles } from '../src/bars/vitality-render.ts'
import { stockColor } from '../src/bars/render.ts'
import { barDefaults, barsDefaults, effectiveBar, groups, parseBars, standardBars, stats } from '../src/bars/settings.ts'

test('gauge layout follows texture paths and rejects missing and ambiguous strips', () => {
  const stock = demoBars(null)
  const textures = strips.map(({ path, width, height, offset, length }) => ({
    path, format: 'RGBA8' as const, image: { width, height, rgba: stock.subarray(offset, offset + length) },
  })).reverse()
  // createUtx writes 123/37. Exercise the tile reader with the CT1 profile,
  // but make sure the unmodified version doesn't pass the real entry point.
  const input = gamePackage(filename, textures)
  assert.throws(() => openBars(input), /L2UI_CT1/)
  const pkg = { ...openUtx(filename, input), version: 125, licensee: 38 }
  assert.deepEqual(readBars(pkg), stock)
  assert.throws(() => readBars({ ...pkg, textures: pkg.textures.slice(1) }), /Gauge_DF_/)
  assert.throws(() => readBars({ ...pkg, textures: [...pkg.textures, pkg.textures[0]!] }), /Gauge_DF_/)
})

test('vitality on a resized patch preserves read-only backgrounds and unrelated exports', async () => {
  const stock = demoVitality(null)
  const tiles = vitalityTiles.map(({ path, side, offset }) => ({
    path, format: 'RGBA8' as const,
    image: { width: side, height: side, rgba: stock.subarray(offset, offset + side * side * 4) },
  }))
  const other = {
    path: 'Misc.Extra', format: 'RGBA8' as const,
    image: { width: 8, height: 8, rgba: new Uint8Array(256).fill(127) },
  }
  const input = gamePackage(patch, [other, ...tiles])
  const opened = openVitality(input)
  const settings = { ...barDefaults, color: '#CC00DD' }
  const result = await opened.build(settings)
  assert.equal(result.length, input.length)
  assert.notDeepEqual(result, input)
  assert.deepEqual(openVitality(result).preview(null), opened.preview(settings))
  const copy = result.slice()
  const pkg = openUtx(patch, input)
  for (const { path, writable } of vitalityTiles) if (writable) {
    const { offset, length } = pkg.texture(path).levels[0]!
    copy.set(input.subarray(offset, offset + length), offset)
  }
  assert.deepEqual(copy, input)
  assert.throws(() => openVitality(gamePackage(patch, tiles.slice(1))), /StatusWnd/)
  assert.throws(() => openVitality(gamePackage(patch, [{ ...tiles[0]!, format: 'DXT5' }, ...tiles.slice(1)])), /StatusWnd/)
})

test('gauge settings: canonical shape, complete, strict own properties, no getters', () => {
  const clean = structuredClone(barsDefaults)
  const parsed = parseBars({ ...clean, main: { ...clean.main, exp: { ...barDefaults, color: '#41cfA4' } } })
  assert.equal(parsed.main.exp.color, '#41CFA4')
  assert(Object.isFrozen(parsed.main.exp))
  assert.deepEqual(parseBars(JSON.parse(JSON.stringify(barsDefaults))), barsDefaults)
  assert(standardBars(barsDefaults))
  let read = false
  for (const value of [
    null, undefined, [], { ...clean, pet: clean.party }, { ...clean, party: clean.pet },
    { ...clean, linked: { ...clean.linked, main: true } }, { ...clean, linked: { ...clean.linked, party: 1 } },
    { ...clean, [Symbol('metadata')]: true }, Object.setPrototypeOf({ ...clean }, { hidden: true }),
    Object.defineProperty({ ...clean }, 'main', { get() { read = true; return clean.main } }),
    Object.defineProperty({ ...clean }, 'party', { enumerable: false, value: clean.party }),
  ]) assert.throws(() => parseBars(value))
  assert(!read)
  for (const changes of [
    { brightness: 49 }, { brightness: 151 }, { brightness: NaN }, { brightness: 70.5 },
    { opacity: -1 }, { opacity: 101 }, { opacity: '1' }, { flat: 0 }, { glow: false },
    { color: '#abc' }, { color: '#12345678' }, { color: false }, { color: 'abcdef' },
  ]) assert.throws(() => parseBars({ ...clean, pet: { ...clean.pet, hp: { ...barDefaults, ...changes } } }))
  assert.throws(() => effectiveBar(clean, 'pet', 'exp'))
  assert.throws(() => openBars(new Uint8Array(64)))
})

test('vitality has its own strict schema and does not change L2UI_CT1 preview or standard flag', () => {
  const { linked, main, party, compact, pet } = barsDefaults
  const old = { linked, main, party, compact, pet }
  assert.deepEqual(parseBars(old, 6), barsDefaults)
  assert.throws(() => parseBars(old))
  assert.throws(() => parseBars(barsDefaults, 6))
  const s = parseBars({ ...old, vitality: { ...barDefaults, color: '#ce23fa', opacity: 0 } })
  assert.equal(s.vitality.color, '#CE23FA')
  assert(Object.isFrozen(s.vitality))
  assert(standardBars(s))
  assert.deepEqual(demoBars(s), demoBars(null))
  for (const v of [undefined, null, {}, { ...barDefaults, brightness: 151 }, { ...barDefaults, color: '#abc' }]) {
    assert.throws(() => parseBars({ ...old, vitality: v }))
  }
})

test('links apply main settings to the matching native strips and preserve local overrides', () => {
  const custom = { ...barDefaults, color: '#CB1343', flat: true }
  const s = { ...barsDefaults, party: { ...barsDefaults.party, hp: custom } }
  assert(standardBars(s))
  assert.deepEqual(demoBars(s), demoBars(null))
  const own = { ...s, linked: { ...s.linked, party: false } }
  assert(!standardBars(own))
  assert.equal(effectiveBar(own, 'party', 'hp'), custom)
  assert.equal(effectiveBar(s, 'party', 'hp'), barDefaults)
  const frame = demoBars({ ...s, main: { ...s.main, mp: custom } })
  const original = demoBars(null)
  assert.equal(frame.length, frameBytes)
  assert.equal(frameBytes, 5760)
  assert.equal(new Set(strips.map(t => t.path)).size, 36)
  let pos = 0
  for (const { group, stat, width, height, offset, length } of strips) {
    assert.equal(height, heights[group])
    assert.equal(width, 4)
    assert.equal(pos, offset)
    pos += length
    assert.match(stockColor(group, stat), /^#[0-9A-F]{6}$/)
    for (let i = offset; i < pos; i += 4) {
      if (stat === 'mp' && original[i + 3]) {
        assert.deepEqual(Array.from(frame.subarray(i, i + 4)), [203, 19, 67, original[i + 3]])
      } else assert.deepEqual(frame.subarray(i, i + 4), original.subarray(i, i + 4))
    }
  }
  assert.equal(pos, frame.length)
  original.fill(0)
  assert.deepEqual(demoBars(null), demoBars(barsDefaults))
})

test('all 12 gauges preserve alpha, cap coverage and relief even on white and black', () => {
  const source = demoBars(null)
  for (const group of groups) for (const stat of stats[group]) {
    const active = strips.filter(t => t.group === group && t.stat === stat)
    const center = active.find(t => t.part === 'center')!
    const paint = (color: string | null, brightness: number, opacity: number, flat: boolean) => demoBars({
      ...barsDefaults, linked: { party: false, compact: false, pet: false },
      [group]: { ...barsDefaults[group], [stat]: { color, brightness, opacity, flat } },
    })
    for (const color of ['#FFFFFF', '#000000']) {
      const out = paint(color, 100, 50, false)
      const distinct = new Set<number>()
      for (const { offset, length } of active) for (let i = offset; i < offset + length; i += 4) {
        assert.equal(out[i + 3], Math.round(source[i + 3]! / 2))
        if (center.offset === offset && out[i + 3]) distinct.add(out[i]!)
      }
      assert(distinct.size >= 2)
    }
    const idx = center.offset + 16
    assert.deepEqual(Array.from(paint('#6688AA', 50, 100, true).slice(idx, idx + 4)), [51, 68, 85, 255])
    assert.deepEqual(Array.from(paint('#6688AA', 150, 100, true).slice(idx, idx + 4)), [153, 204, 255, 255])
    assert.equal(paint(null, 100, 0, false)[idx + 3], 0)
    assert.equal(paint(null, 50, 100, false)[idx], Math.round(source[idx]! / 2))
    assert.deepEqual(paint(null, 100, 100, true), paint(stockColor(group, stat), 100, 100, true))
  }
})
