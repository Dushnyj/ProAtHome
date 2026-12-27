import assert from 'node:assert/strict'
import test from 'node:test'
import { openProof } from '../../tools/highlight/codec.ts'
import { persistentDefaults, renderPersistent } from '../../src/highlight/persistent.ts'
import { activationDefaults, renderActivation } from '../../src/highlight/activation.ts'

const proof = openProof()
const visible = (frame: Uint8Array) => frame.some((v, i) => i % 4 === 3 && v !== 0)

// Follow the center of light on the outermost ring of *decoded* pixels.
// A constant brightness score alone would miss a dot skipping a corner.
function perimeterPhase(frame: Uint8Array, size: number, channel: number) {
  const last = size - 1
  let u = 0, v = 0
  for (let y = 0; y <= last; y++) for (let x = 0; x <= last; x++) {
    if (x > 0 && x < last && y > 0 && y < last) continue
    const along = y === 0 ? x : x === last ? last + y : y === last ? last * 3 - x : last * 4 - y
    const angle = along * Math.PI / (2 * last)
    const at = (y * 32 + x) * 4
    const light = frame[at + channel]! * frame[at + 3]!
    u += light * Math.cos(angle)
    v += light * Math.sin(angle)
  }
  return Math.atan2(v, u) / (Math.PI * 2)
}

test('Orbiting highlights in both directions move by one native tick, including the wrap', () => {
  for (const side of [26, 32] as const) for (const reverse of [false, true]) {
    for (const design of ['flow', 'comet'] as const) {
      const style = persistentDefaults(design, side)
      assert(style.design === design)
      const input = Array.from({ length: 13 }, (_, i) => renderPersistent({ ...style, reverse }, side, i))
      const frames = proof.roundtrip(side === 26 ? 'shot' : 'silver', input)
      const phases = frames.map(rgba => perimeterPhase(rgba, side, design === 'flow' ? 1 : 2))
      for (const [i, phase] of phases.entries()) {
        const step = phases[(i + 1) % phases.length]! - phase
        const ticks = (step - Math.round(step)) * phases.length
        assert(Math.abs(ticks - (reverse ? -1 : 1)) < .07, design + ' frame ' + i + ': ' + ticks)
      }
    }
  }
})

// Compare the direction and the timing of the central pass with the
// client's own diagonal, not with the phase assumed by the generator.
test('The soft sweep travels from bottom left to top right and crosses each type of slot at its own phase', () => {
  for (const [track, side] of [['silver', 32], ['shot', 26]] as const) {
    function crossing(frames: Uint8Array[]) {
      const positions = frames.map(rgba => {
        let weight = 0, moment = 0
        for (let x = 3; x < side - 3; x++) {
          const y = side - 1 - x
          const i = 4 * (y * 32 + x)
          const light = Math.max(0, rgba[i + 3]! * rgba[i]! / 255 - 7)
          moment += light * (x - y)
          weight += light
        }
        return weight > 40 ? moment / weight : null
      })
      const first = positions.findIndex(p => p !== null && p < -side / 4)
      const passed = positions.findIndex((p, i) => i > first && p !== null && p > 0)
      assert(first >= 0 && passed > first && positions.slice(passed).some(p => p !== null && p > side / 4))
      return passed
    }
    const stock = crossing(proof.stock(track))
    const frames = Array.from({ length: 13 }, (_, i) => renderPersistent(persistentDefaults('glint', side), side, i))
    assert(Math.abs(crossing(proof.roundtrip(track, frames)) - stock) <= 1, track)
  }
})

test('Highlight: all 49 stock frames round-trip unchanged, with detached snapshots', () => {
  for (const track of ['silver', 'gold', 'shot', 'flash'] as const) {
    const source = proof.stock(track)
    assert.equal(source.length, track === 'flash' ? 10 : 13)
    assert(source.every(frame => frame.length === (track === 'flash' ? 64 : 32) ** 2 * 4))
    const result = proof.roundtrip(track, source)
    assert.deepEqual(result, source)
    result[0]!.fill(255)
    assert.deepEqual(proof.stock(track), source)
    source[1]!.fill(0)
    assert(visible(proof.stock(track)[1]!))
  }
  const silver = proof.stock('silver'), gold = proof.stock('gold')
  for (const [i, frame] of silver.entries()) {
    assert(!Buffer.from(frame).equals(gold[i]!))
    for (let a = 3; a < frame.length; a += 4) assert.equal(frame[a], gold[i]![a])
  }
})

test('Highlight: reject incomplete or oversize frames and padded DXT3 pixels before compression', () => {
  const shot = proof.stock('shot')
  assert.throws(() => proof.roundtrip('shot', shot.slice(1)), /frame count/)
  assert.throws(() => proof.roundtrip('gold', proof.stock('flash')), /frame count/)
  const badSize = [...shot]
  badSize[3] = new Uint8Array(26 * 26 * 4)
  assert.throws(() => proof.roundtrip('shot', badSize), /full RGBA/)
  badSize[3] = new Uint8Array(64 * 64 * 4)
  assert.throws(() => proof.roundtrip('shot', badSize), /full RGBA/)
  for (const [x, y] of [[26, 0], [0, 26], [31, 31]] as const) {
    const at = (y * 32 + x) * 4 + 3
    shot[11]![at] = 1 // would round away to zero if checked only after DXT3
    assert.throws(() => proof.roundtrip('shot', shot), /padding/)
    shot[11]![at] = 0
  }
  for (const frame of [0, 9]) {
    const flash = proof.stock('flash')
    flash[frame]![3] = 1
    assert.throws(() => proof.roundtrip('flash', flash), /flash endpoint/)
  }
})

test('Highlight: authored motion survives the real codecs and an intervening off pass', () => {
  const style = persistentDefaults('comet', 26)
  const input = Array.from({ length: 13 }, (_, i) => renderPersistent(style, 26, i))
  const result = proof.roundtrip('shot', input)
  assert(result.every(visible))
  assert(result.some(frame => Buffer.compare(frame, result[0]!) !== 0))
  for (const frame of result) for (let i = 3; i < frame.length; i += 4) {
    assert.equal(frame[i]! % 17, 0, 'DXT3 alpha is four bits')
    const pixel = i >> 2
    if (pixel % 32 >= 26 || pixel >= 26 * 32) assert.equal(frame[i], 0)
  }
  const off = proof.roundtrip('shot', input.map(frame => new Uint8Array(frame.length)))
  assert(!off.some(visible))
  assert.deepEqual(proof.roundtrip('shot', input), result)
  const reflection = persistentDefaults('reflection', 32)
  const rgba = Array.from({ length: 13 }, (_, i) => renderPersistent(reflection, 32, i))
  for (const name of ['silver', 'gold'] as const) assert.deepEqual(proof.roundtrip(name, rgba), rgba)
  const flash = activationDefaults('flash')
  const activation = Array.from({ length: 10 }, (_, i) => renderActivation(flash, i))
  assert.deepEqual(proof.roundtrip('flash', activation), activation)
  assert(!visible(activation[0]!) && !visible(activation[9]!))
  assert(activation.slice(1, 9).some(visible))
})
