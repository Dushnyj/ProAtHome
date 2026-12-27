import assert from 'node:assert/strict'
import test from 'node:test'
import { previewAt, previewTrack } from '../src/highlight/frames.ts'
import { persistentDesigns } from '../src/highlight/persistent.ts'
import { highlightProfile } from '../src/highlight/profile.ts'
import { styleDefault } from '../src/highlight/settings.ts'

const { count, size } = highlightProfile.silver
const step = size * size * 4
// Compare the visible change over both black and white, not RGB stored
// underneath transparent pixels. Include 12 -> 0 just like any other step.
function distance(a: Uint8Array, b: Uint8Array) {
  let total = 0
  for (let i = 0; i < step; i += 4) {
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
  test('Active skills / ' + preset + ': readable, continuous 13-frame loop and exact stills', () => {
    const clip = previewTrack('silver', entry)
    const frames = Array.from({ length: count }, (_, n) => clip.subarray(n * step, (n + 1) * step))
    assert.equal(new Set(frames.map(f => Buffer.from(f).toString('base64'))).size, count)
    const changes = frames.map((frame, i) => {
      assert.deepEqual(frame, previewAt('silver', entry, i))
      let centre = 0, rim = 0
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const opacity = frame[(x + y * size) * 4 + 3]! / 255
        const depth = Math.min(x, y, size - x - 1, size - y - 1)
        if (depth >= 8) centre += opacity
        if (depth < 3) rim += opacity
      }
      assert(centre < 16 * 16 * .24, 'Icon obscured at frame ' + i)
      assert(rim > 28, 'Active edge disappears at frame ' + i)
      return distance(frame, frames[(i + 1) % count]!)
    })
    const mean = changes.reduce((a, b) => a + b) / count
    assert(mean > 3, 'Motion too faint: ' + mean)
    assert(Math.max(...changes) < mean * 2.5, 'Abrupt step: ' + changes.join(','))
  })

  test('Active skills / ' + preset + ': custom style, containment and playback direction', () => {
    const style = styleDefault('silver', preset)
    assert(!('inward' in style))
    const clip = (values: Partial<typeof style>) => previewTrack('silver',
      { ...entry, styles: { [preset]: { ...style, ...values } } })
    assert(clip({ opacity: 0 }).every(n => !n))
    const base = clip({})
    for (const change of [{ color: '#1041E8' }, { accent: '#FF10F4' }, { thickness: 3 }, { shade: 51 }]) {
      assert(!Buffer.from(base).equals(clip(change)), JSON.stringify(change))
    }
    if (preset !== 'comet') assert(!Buffer.from(base).equals(clip({ keyline: null })))
    if ('strength' in style) {
      const still = clip({ strength: 0 })
      assert(!Buffer.from(base).equals(still))
      assert(still.every((v, i) => v === still[i % step]), 'Light moves at zero intensity')
    }
    if ('trail' in style) assert(!Buffer.from(base).equals(clip({ trail: 75 })))
    if ('length' in style) assert(!Buffer.from(base).equals(clip({ length: 3 })))
    if ('minimum' in style) assert(!Buffer.from(base).equals(clip({ minimum: 95 })))
    if ('width' in style) assert(!Buffer.from(base).equals(clip({ width: 18 })))
    const narrow = clip({ inset: 3, thickness: 3 })
    assert(narrow.every((v, i) => {
      const pos = (i % step) >> 2, x = pos % size, y = Math.floor(pos / size)
      return !v || (x >= 3 && x < size - 3 && y >= 3 && y < size - 3)
    }))
    if ('reverse' in style) {
      const back = clip({ reverse: true })
      for (let i = 0; i < count; i++) {
        const j = (count - i) % count
        assert.deepEqual(back.subarray(i * step, (i+1) * step), base.subarray(j * step, (j+1) * step))
      }
    }
  })
}
