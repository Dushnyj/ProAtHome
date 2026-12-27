// Offline proof only: the source packages are immutable local fixtures.
// Return images decoded from a reopened UTX, never a deployment payload.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { openUtx, type UtxPackage } from 'utx-engine'
import { filename as skillFile, originalHash as skillHash } from '../../src/cooldown/profile.ts'
import { filename as patchFile, originalHash as patchHash } from '../../src/bars/vitality-render.ts'

export type Track = 'silver' | 'gold' | 'shot' | 'flash'

function fixture(folder: string, file: string, hash: string) {
  const path = resolve(import.meta.dirname, '../../fixtures/local', folder, 'SysTextures', file)
  assert.equal(realpathSync(path), path, file + ': unexpected fixture path')
  const bytes = readFileSync(path)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, file + ': unexpected fixture SHA-256')
  return { bytes, pkg: openUtx(file, bytes) }
}

function series(source: ReturnType<typeof fixture>, prefix: string, count: number, digits: number, side: 26 | 32 | 64) {
  const { bytes, pkg } = source
  const size = side === 26 ? 32 : side
  const format = side === 26 ? 'DXT3' : 'RGBA8'
  const frames = Array.from({ length: count }, (_, i) => {
    const path = prefix + String(i + 1).padStart(digits, '0')
    const t = pkg.texture(path)
    assert(t.path === path && t.editable && t.format === format && t.width === size && t.height === size &&
      t.levels.length === 1 && !t.emptyTailLevels, path + ': incompatible texture')
    const level = t.levels[0]!
    assert(level.width === size && level.height === size && level.length === size * size * (side === 26 ? 1 : 4),
      path + ': incompatible mip')
    return { path, ...level }
  })
  // Package order differs from frame order. Check actual gaps, not just
  // the SDK change list: a neighboring toggle or a cooldown must not move.
  const spans = [...frames].sort((a, b) => a.offset - b.offset)
  function checkFrame(rgba: Uint8Array, i: number) {
    const { path } = frames[i]!
    assert(rgba instanceof Uint8Array && rgba.length === size * size * 4, path + ': expected full RGBA frame')
    if (side === 26) {
      // Trailing DXT blocks share endpoints with visible texels, so RGB
      // outside the client crop need not be zero. Their alpha must be.
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (x < side && y < side) continue
        assert.equal(rgba[(y * size + x) * 4 + 3], 0, path + ': nontransparent padding')
      }
    } else if (side === 64 && (i === 0 || i === count - 1)) {
      for (let p = 3; p < rgba.length; p += 4) assert.equal(rgba[p], 0, path + ': flash endpoint must be clear')
    }
    return rgba
  }
  function stock() {
    return frames.map(({ path }, i) => checkFrame(pkg.pixels(path).rgba, i))
  }
  function checkPackage(output: Uint8Array): UtxPackage {
    assert.equal(output.length, bytes.length, prefix + ': package size changed')
    let end = 0
    for (const { offset, length } of spans) {
      assert(end <= offset && offset + length <= bytes.length, prefix + ': overlapping spans')
      assert.equal(Buffer.compare(bytes.subarray(end, offset), output.subarray(end, offset)), 0,
        prefix + ': change outside the selected track')
      end = offset + length
    }
    assert.equal(Buffer.compare(bytes.subarray(end), output.subarray(end)), 0, prefix + ': changed trailing bytes')
    return openUtx(pkg.filename, output)
  }
  function roundtrip(input: readonly Uint8Array[]) {
    assert.equal(input.length, count, prefix + ': wrong frame count')
    const edits = frames.map(({ path }, i) => ({
      path, image: { width: size, height: size, rgba: checkFrame(input[i]!, i) },
    }))
    const { bytes: output } = pkg.build(edits)
    const reopened = checkPackage(output)
    return edits.map((edit, i) => {
      const { offset, length, path } = frames[i]!
      if (!Buffer.compare(edit.image.rgba, pkg.pixels(path).rgba)) {
        assert.equal(Buffer.compare(bytes.subarray(offset, offset + length), output.subarray(offset, offset + length)),
          0, path + ': original frame was recompressed')
      }
      const rgba = checkFrame(reopened.pixels(path).rgba, i)
      assert.deepEqual(rgba, pkg.preview(edit).rgba, path + ': SDK preview and readback differ')
      if (format === 'RGBA8') assert.equal(Buffer.compare(rgba, edit.image.rgba), 0, path + ': RGBA8 differs')
      return rgba
    })
  }
  return { stock, roundtrip }
}

export function openProof() {
  const skills = fixture('Scryde', skillFile, skillHash)
  const patch = fixture('Scryde-stock', patchFile, patchHash)
  const tracks = {
    silver: series(skills, 'ToggleEffect.ToggleEffect', 13, 3, 32),
    gold: series(skills, 'ToggleEffect.ToggleEffectG', 13, 3, 32),
    shot: series(patch, 'AutoShotItemWnd.ShotToggleEffect_', 13, 2, 26),
    flash: series(patch, 'AutoShotItemWnd.shotactivate_', 10, 2, 64),
  }
  return {
    stock: (track: Track) => tracks[track].stock(),
    roundtrip: (track: Track, rgba: readonly Uint8Array[]) => tracks[track].roundtrip(rgba),
  }
}
