import test from 'node:test'
import assert from 'node:assert/strict'
import { persistentDesigns, persistentDefaults, renderPersistent } from '../src/highlight/persistent.ts'

const key = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
const alpha = (frame: Uint8Array, x: number, y: number) => frame[(32 * y + x) * 4 + 3]!
const cycles = new Set(['pulse', 'flow', 'comet', 'glint', 'reflection'])

for (const side of [32, 26] as const) {
  test('Classic ' + side + ': no glyphs intrude into the icon and the centre remains readable', () => {
    const depth = side === 26 ? 2 : 3
    for (const design of persistentDesigns) {
      const style = persistentDefaults(design, side)
      for (let i = 0; i < 13; i++) {
        const rgba = renderPersistent(style, side, i)
        let solid = 0
        for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
          const a = alpha(rgba, x, y)
          if (a >= 240) solid++
          if (Math.min(x, y, side - 1 - x, side - 1 - y) >= depth) {
            assert(a <= 92, design + ' crosses the image at ' + x + ',' + y)
          }
        }
        assert(solid < side * 2, design + ' is a solid painted box')
      }
    }
  })

  test('Classic ' + side + ': highlight and shadow follow the original bevel direction', () => {
    const plate = renderPersistent(persistentDefaults('bevel', side), side, 0)
    const brightness = (x: number, y: number) => {
      const i = (32 * y + x) * 4
      return (plate[i]! + plate[i+1]! + plate[i+2]!) * plate[i+3]!
    }
    const inner = side === 26 ? 1 : 2
    assert(brightness(side / 2, inner) > brightness(side / 2, side - 1 - inner))
    assert(brightness(side - 1 - inner, side / 2) > brightness(inner, side / 2))
    assert(alpha(plate, side / 2, side / 2) < 30)
  })

  test('Highlights ' + side + ': only decorate the visible square, never bake in the skill', () => {
    const designs = new Set<string>()
    for (const design of persistentDesigns) {
      const settings = persistentDefaults(design, side)
      const views = Array.from({ length: 13 }, (_, i) => renderPersistent(settings, side, i))
      const distinct = new Set(views.map(key))
      assert.equal(distinct.size, side === 26 || cycles.has(design) ? 13 : 1, design)
      designs.add(key(views[0]!))
      for (const frame of views) {
        assert.equal(frame.length, 32 * 32 * 4)
        let peak = 0, middle = 0
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
          const a = alpha(frame, x, y)
          if (x >= side || y >= side) assert.equal(a, 0, 'Padding: ' + design)
          if (Math.max(Math.abs(x - side / 2 + .5), Math.abs(y - side / 2 + .5)) < 6) middle += a
          peak = Math.max(a, peak)
        }
        assert(peak >= 75, design + ' disappeared while active')
        assert(middle < 144 * 50, design + ' hides the icon')
      }
      const invisible = renderPersistent({ ...settings, opacity: 0 }, side, 4)
      assert(invisible.every(x => x === 0))
      assert.deepEqual(renderPersistent(settings, side, 8), views[8])
    }
    assert.equal(designs.size, 10)
  })
  test('Highlights ' + side + ': seamless motion at the native frame count including last to first', () => {
    for (const design of persistentDesigns.filter(k => side === 26 || cycles.has(k))) {
      const frames = Array.from({ length: 13 }, (_, i) => renderPersistent(persistentDefaults(design, side), side, i))
      const deltas = frames.map((a, i) => {
        const b = frames[(i + 1) % frames.length]!
        let delta = 0
        for (let j = 0; j < a.length; j += 4) {
          for (let c = 0; c < 3; c++) delta += Math.abs(a[j+c]! * a[j+3]! - b[j+c]! * b[j+3]!)
        }
        return delta
      })
      const normal = deltas.slice(0, -1).sort((a, b) => a - b)[6]!
      assert(normal > 0 && deltas.at(-1)! < normal * 2.2, design + ' jumps on loop')
    }
  })
}

test('Persistent tracks validate native dimensions, frame range and requested ink', () => {
  const s = persistentDefaults('outline')
  assert.throws(() => renderPersistent(s, 32, -1))
  assert.throws(() => renderPersistent(s, 26, 13))
  assert.throws(() => renderPersistent({ ...s, color: 'lime' }, 26, 1))
  assert.throws(() => renderPersistent({ ...s, opacity: NaN }, 32, 2))
  const red = renderPersistent({ ...s, color: '#FF0000', keyline: null, opacity: 100, inset: 2, thickness: 1 }, 26, 0)
  assert.equal(alpha(red, 12, 0), 0)
  assert.deepEqual([...red.slice((2*32+12)*4, (2*32+13)*4)], [255, 0, 0, 255])
  assert.equal(alpha(red, 12, 3), 0)
})
