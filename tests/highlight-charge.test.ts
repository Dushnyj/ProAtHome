import test from 'node:test'
import assert from 'node:assert/strict'
import { activationDesigns } from '../src/highlight/activation.ts'
import { persistentDesigns } from '../src/highlight/persistent.ts'
import { previewAt, previewTrack } from '../src/highlight/frames.ts'
import { highlightProfile } from '../src/highlight/profile.ts'
import { styleDefault, type Style, type TrackSettings } from '../src/highlight/settings.ts'

function readback(track: 'shot' | 'flash', entry: TrackSettings) {
  const { count, size } = highlightProfile[track]
  const pixels = previewTrack(track, entry), step = size * size * 4
  return Array.from({ length: count }, (_, n) => {
    const frame = pixels.subarray(n * step, (n + 1) * step)
    assert.deepEqual(frame, previewAt(track, entry, n))
    return frame
  })
}

// Ignore hidden DXT3 endpoints. A change must actually be visible on a
// light or dark item, not just have different RGB under transparent pixels.
function distance(a: Uint8Array, b: Uint8Array) {
  let total = 0
  for (let i = 0; i < a.length; i += 4) {
    const x = a[i + 3]! / 255, y = b[i + 3]! / 255
    for (let c = i; c < i + 3; c++) {
      const d = a[c]! * x - b[c]! * y
      total += (Math.abs(d) + Math.abs(d - 255 * (x - y))) / (6 * 255)
    }
  }
  return total
}

for (const preset of persistentDesigns) {
  const entry = { enabled: true, preset, styles: {} }
  test('Auto-shots / ' + preset + ': active through the entire native DXT3 cycle', () => {
    const frames = readback('shot', entry)
    const changes = frames.map((frame, i) => {
      for (const other of frames.slice(0, i)) assert(distance(other, frame) > 0, 'Duplicate visible phase ' + i)
      let edge = 0, centre = 0
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const a = frame[4 * (y * 32 + x) + 3]!
        assert.equal(a % 17, 0)
        if (x >= 26 || y >= 26) assert.equal(a, 0)
        else if (Math.min(x, y, 25-x, 25-y) < 2) edge += a / 255
        else centre += a / 255
      }
      assert(edge >= 21, 'Active edge disappears at ' + i)
      assert(centre < .22 * 22 * 22, 'Obscured item')
      return distance(frame, frames[(i + 1) % frames.length]!)
    })
    const mean = changes.reduce((sum, v) => sum + v) / frames.length
    assert(mean > 2, 'Motion too faint: ' + mean)
    assert(Math.max(...changes) < mean * 2.5, 'Abrupt step: ' + changes.join(','))
  })

  test('Auto-shots / ' + preset + ': controls survive compression and reverse is exact', () => {
    const s = styleDefault('shot', preset)
    assert(!('inward' in s))
    const custom = (style: Style) => previewTrack('shot', { ...entry, styles: { [preset]: style } })
    const base = custom(s)
    for (const patch of [{ accent: '#FF1861' }, { color: '#1122EE' }, { thickness: 3 - s.thickness },
      { shade: 51 }, ...(preset === 'comet' ? [] : [{ keyline: null }])]) {
      assert(distance(base, custom({ ...s, ...patch })) > 0, JSON.stringify(patch))
    }
    const hidden = custom({ ...s, opacity: 0 })
    assert(hidden.every((v, i) => i % 4 !== 3 || v === 0))
    const inset = custom({ ...s, inset: 3, thickness: 2 })
    assert(inset.every((v, i) => {
      const x = (i >> 2) % 32, y = (i >> 7) % 32
      return i % 4 !== 3 || !v || (x >= 3 && x < 23 && y >= 3 && y < 23)
    }))
    if ('reverse' in s) {
      const reversed = custom({ ...s, reverse: true })
      const n = highlightProfile.shot.count, step = base.length / n
      for (let i = 0; i < n; i++) {
        const j = (n - i) % n
        assert.deepEqual(reversed.subarray(i*step, (i+1)*step), base.subarray(j*step, (j+1)*step))
      }
    }
  })
}

test('Shot activation: every authored burst has eight distinct poses and a clear rest', () => {
  for (const preset of activationDesigns) {
    const frames = readback('flash', { enabled: true, preset, styles: {} })
    assert(frames[0]!.every(v => !v) && frames.at(-1)!.every(v => !v))
    for (let i = 1; i < frames.length - 1; i++) {
      const f = frames[i]!
      for (const previous of frames.slice(0, i)) assert(distance(previous, f) > 0, preset)
      for (let y = 19; y < 45; y++) for (let x = 19; x < 45; x++) assert.equal(f[(x + y * 64) * 4 + 3], 0)
    }
  }
})
