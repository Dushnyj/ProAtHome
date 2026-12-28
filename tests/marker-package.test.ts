import assert from 'node:assert/strict'
import test from 'node:test'
import { openUtx, type TextureSource } from 'utx-engine'
import { demoMarker, openMarker } from '../src/marker/index.ts'
import { filename, manifest, markerSide, paths } from '../src/marker/profile.ts'
import { markerDefaults, markerParts } from '../src/marker/settings.ts'
import { gamePackage } from './fixture.ts'

function sprite(path: string, side: number): TextureSource {
  return { path, format: 'DXT1', mips: 'full',
    image: { width: side, height: side, rgba: new Uint8Array(side * side * 4).fill(255) } }
}

const parts = markerParts.map(part => sprite(paths[part], markerSide(part)))

test('Movement marker follows relocated levels without touching other effects', () => {
  const original = gamePackage(filename, parts)
  const updated = gamePackage(filename, [sprite('etc.Unrelated', 32), ...parts.toReversed()])
  const before = manifest(openUtx(filename, original), original.length)
  const spans = manifest(openUtx(filename, updated), updated.length)
  assert.notEqual(updated.length, original.length)
  assert.notEqual(spans[0]!.offset, before[0]!.offset)
  const marker = openMarker(updated)
  assert.deepEqual(marker.native, openMarker(original).native)
  const result = marker.build(markerDefaults)
  assert.equal(result.length, updated.length)
  assert.notDeepEqual(result, updated)
  const reopened = openMarker(result)
  assert.ok(reopened.standard)
  assert.deepEqual(reopened.pixels, demoMarker(null))
  assert.deepEqual(reopened.build(markerDefaults), result)
  const restored = result.slice()
  for (const { offset, length } of spans) restored.set(updated.subarray(offset, offset + length), offset)
  assert.deepEqual(restored, updated)
})

test('Movement marker rejects missing parts, incomplete mip chains and truncated packages', () => {
  const others = parts.slice(1)
  const missing = gamePackage(filename, others)
  assert.throws(() => openMarker(missing), /Несовместимая структура метки/)
  const shortChain = gamePackage(filename, [{ ...parts[0]!, mips: 1 }, ...others])
  assert.throws(() => openMarker(shortChain), /Несовместимая структура метки/)
  const bytes = gamePackage(filename, parts)
  assert.throws(() => openMarker(bytes.subarray(0, bytes.length >> 1)))
})

test('Movement marker refuses levels that overlap or extend beyond the actual package', () => {
  const bytes = gamePackage(filename, parts)
  const pkg = openUtx(filename, bytes)
  const [first, ...others] = pkg.textures
  assert.ok(first)
  for (const offset of [first.levels[1]!.offset, bytes.length - first.levels[0]!.length + 1]) {
    const levels = [{ ...first.levels[0]!, offset }, ...first.levels.slice(1)]
    const textures = [{ ...first, levels }, ...others]
    assert.throws(() => manifest({ ...pkg, textures }, bytes.length), /Несовместимая структура метки/)
  }
})
