import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openUtx, type UtxPackage } from 'utx-engine'
import { readLevel, writeLevel } from 'utx-engine/native'
import { demoMarker, matchesMarker, openMarker } from '../../src/marker/index.ts'
import { fileSize, filename, manifest, originalHash, paths } from '../../src/marker/profile.ts'
import { markerDefaults, markerPresets, type MarkerSettings } from '../../src/marker/settings.ts'

const path = 'fixtures/local/Scryde/SysTextures/' + filename
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const custom: MarkerSettings = {
  ...markerDefaults, preset: 'lunar', size: 77, brightness: 87, glow: 115, flash: 35,
  colors: { ring: '#FD507B', arrows: '#24E280', glow: '#B75AFE', flash: '#FBBA22' },
}

// Check the SDK's own directory, not the renderer atlas or its offset table.
// The four objects are not stored in logical order in the Scryde package.
function ranges(pkg: UtxPackage) {
  const result = ([
    ['etc.fx_m_t0150', 512], ['etc.fx_m_t0151', 256],
    ['etc.fx_m_t0152', 256], ['etc.fx_m_t0153', 256],
  ] as const).flatMap(([name, side]) => {
    const t = pkg.texture(name)
    assert.equal(t.format, 'DXT1')
    assert.equal(t.levels.length, side === 512 ? 10 : 9)
    return t.levels.map(({ width, height, length, offset }, level) => {
      assert.equal(width, side >> level)
      assert.equal(height, width)
      assert.equal(length, Math.ceil(width / 4) ** 2 * 8)
      return { name, level, width, offset, length }
    })
  })
  assert.equal(result.length, 37)
  return result
}
type Ranges = ReturnType<typeof ranges>
function native(input: Uint8Array, spans: Ranges) {
  return Buffer.concat(spans.map(({ offset, length }) => readLevel(filename, input, offset, length)))
}

function unchanged(original: Buffer, output: Uint8Array, editable: Ranges) {
  assert.equal(original.length, output.length)
  let end = 0
  for (const { offset, length } of [...editable].sort((a, b) => a.offset - b.offset)) {
    assert(offset >= end)
    assert(original.subarray(end, offset).equals(output.subarray(end, offset)), 'Unexpected change before ' + offset)
    end = offset + length
  }
  assert(original.subarray(end).equals(output.subarray(end)), 'Unexpected change after marker')
}

function meanLight(rgba: Uint8Array) {
  let red = 0, green = 0, blue = 0, transparent = 0
  for (let i = 0; i < rgba.length; i += 4) {
    red += rgba[i]!
    green += rgba[i + 1]!
    blue += rgba[i + 2]!
    if (rgba[i + 3] !== 255) transparent++
  }
  assert.equal(transparent, 0, 'Unexpected DXT1 cutout')
  return [red, green, blue].map(n => n * 4 / rgba.length)
}

test('GamekitEffectsTextures: all marker presets round-trip four sprites and 37 native levels without touching other data', async () => {
  const input = await readFile(path)
  assert.equal(input.length, fileSize)
  assert.equal(hash(input), originalHash)
  const spans = ranges(openUtx(filename, input))
  const base = openMarker(input)
  assert(base.standard)
  assert(native(input, spans).equals(base.native))
  assert.deepEqual(base.pixels, demoMarker(null))
  const seen: Buffer[] = []
  for (const preset of markerPresets) {
    const settings = { ...markerDefaults, preset }
    const output = base.build(settings)
    unchanged(input, output, spans)
    if (preset === 'standard') assert(input.equals(output))
    const result = openMarker(output)
    assert.equal(result.standard, preset === 'standard')
    assert(matchesMarker(result.native, settings), preset)
    const actual = native(output, spans)
    assert(actual.equals(result.native), preset + ': native block order')
    assert(!seen.some(other => other.equals(actual)), preset + ': identical native output')
    seen.push(actual)

    const reopened = openUtx(filename, output)
    assert.deepEqual(ranges(reopened), spans)
    const preview = demoMarker(settings)
    assert.deepEqual(preview, result.pixels, preset)
    let top = 0, levelZero: number[] = []
    for (const { name, level, width, length, offset } of spans) {
      const label = preset + ' ' + name + ' mip ' + level
      const { rgba } = reopened.pixels(name, level)
      assert.equal(rgba.length, width * width * 4, label)
      const channels = meanLight(rgba)
      if (!level) {
        assert(Buffer.from(preview.subarray(top, top + rgba.length)).equals(rgba), label + ': preview')
        top += rgba.length
        levelZero = channels
        if (preset !== 'standard') assert(!input.subarray(offset, offset + length).equals(output.subarray(offset, offset + length)), label)
      } else {
        // Averaging additive light before BC1 compression keeps the mean
        // close to level zero, even in the final single-block levels.
        for (const [i, value] of channels.entries()) assert(Math.abs(value - levelZero[i]!) < 12, label)
      }
    }
    assert.equal(top, preview.length)
  }
  assert.equal(hash(input), originalHash)
})

test('Marker: replacing a foreign marker and restoring stock preserve a separate edited effect', async () => {
  const input = await readFile(path)
  const pkg = openUtx(filename, input), spans = ranges(pkg)
  const other = pkg.texture('water.fx_m_t0040').levels[0]!
  const unrelated = readLevel(filename, input, other.offset, other.length)
  unrelated[0] = unrelated[0]! ^ 0xff
  writeLevel(filename, input, other.offset, unrelated)
  const foreign = Buffer.from(input)
  for (const { offset, length } of spans) {
    const bright = new Uint8Array(length)
    for (let start = 0; start < length; start += 8) bright.fill(255, start, start + 2)
    writeLevel(filename, foreign, offset, bright)
  }
  const edited = openMarker(foreign)
  assert(!edited.standard)
  assert(edited.pixels.every(channel => channel === 255))
  const rebuilt = edited.build(custom)
  unchanged(foreign, rebuilt, spans)
  // The custom palette changes every layer, so a stale authored tail
  // must not survive even if the main preview happens to look correct.
  for (const { offset, length, name, level } of spans) {
    const written = rebuilt.subarray(offset, offset + length)
    assert(!input.subarray(offset, offset + length).equals(written), name + ': stock remained at mip ' + level)
    assert(!foreign.subarray(offset, offset + length).equals(written), name + ': foreign pixels at mip ' + level)
  }
  const fresh = openMarker(input)
  assert(fresh.standard, 'A non-marker edit must not change the marker baseline')
  assert(Buffer.from(fresh.build(custom)).equals(rebuilt), 'A previous marker has leaked into the new design')
  const result = openMarker(rebuilt)
  assert(matchesMarker(result.native, custom))
  assert.deepEqual(result.pixels, demoMarker(custom))
  assert(input.equals(result.build(markerDefaults)), 'Stock must restore every authored level, not the whole UTX')
  assert(!matchesMarker(edited.native, custom))
})

test('Marker: tail-only edits invalidate a match; hiding a component clears all its levels, including 2×2 and 1×1', async () => {
  const input = await readFile(path)
  const spans = ranges(openUtx(filename, input))
  const changed = Buffer.from(input)
  for (const { offset, length, width } of spans) if (width <= 2) {
    assert.equal(length, 8)
    const block = readLevel(filename, input, offset, length)
    block[0] = block[0]! ^ 0xff
    writeLevel(filename, changed, offset, block)
  }
  const edited = openMarker(changed)
  assert.deepEqual(edited.pixels, demoMarker(null))
  assert(!edited.standard && !matchesMarker(edited.native, markerDefaults))
  assert(input.equals(edited.build(markerDefaults)))
  const hidden = { ...markerDefaults, visible: { ring: true, arrows: false, glow: true, flash: false } }
  const bytes = edited.build(hidden)
  unchanged(input, bytes, spans.filter(s => s.name === paths.arrows || s.name === paths.flash))
  const result = openMarker(bytes)
  assert(matchesMarker(result.native, hidden))
  assert.deepEqual(result.pixels, demoMarker(hidden))
  const reset = openUtx(filename, bytes)
  for (const { name, level } of spans) if (name === paths.arrows || name === paths.flash) {
    assert.deepEqual(meanLight(reset.pixels(name, level).rgba), [0, 0, 0], name + ' mip ' + level)
  }
  const invisible = edited.build({ ...custom, brightness: 0 })
  const dark = openUtx(filename, invisible)
  for (const { name, level } of spans) assert.deepEqual(meanLight(dark.pixels(name, level).rgba), [0, 0, 0])
  assert(input.equals(result.build(markerDefaults)))
})

test('Marker: reject incomplete packages and ambiguous, malformed or overlapping texture chains', async () => {
  const input = await readFile(path)
  assert.throws(() => openMarker(input.subarray(1)))
  const pkg = openUtx(filename, input)
  const ring = pkg.texture(paths.ring)
  const other = pkg.textures.filter(t => t.path !== ring.path)
  assert.throws(() => manifest({ ...pkg, textures: other }))
  assert.throws(() => manifest({ ...pkg, textures: [...pkg.textures, { ...ring, path: ring.path.toUpperCase() }] }))
  assert.throws(() => manifest({ ...pkg, version: pkg.version + 1 }))
  for (const invalid of [
    { ...ring, editable: false }, { ...ring, format: 'DXT5' as const }, { ...ring, width: 256 },
    { ...ring, levels: ring.levels.slice(0, -1) },
    { ...ring, levels: ring.levels.map((l, i) => i ? l : { ...l, offset: ring.levels[1]!.offset }) },
    { ...ring, levels: ring.levels.map((l, i) => i ? l : { ...l, offset: fileSize - 1 }) },
  ]) assert.throws(() => manifest({ ...pkg, textures: [...other, invalid] }))
  input.fill(0, 0, 64)
  assert.throws(() => openMarker(input))
})
