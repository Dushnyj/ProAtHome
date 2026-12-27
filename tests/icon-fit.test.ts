import assert from 'node:assert/strict'
import test from 'node:test'
import { errorText } from '../src/messages.ts'
import { fitIcon } from '../src/targets/fit.ts'
import { importIcon } from '../tools/studio/icon-import.ts'

const pixel = (data: Uint8Array, x: number, y: number) => [...data.slice(4 * (y * 32 + x), 4 * (y * 32 + x + 1))]

test('remove empty margins and fit without stretching or leaking invisible RGB', () => {
  const src = new Uint8ClampedArray(13 * 9 * 4)
  for (let i = 0; i < src.length; i += 4) src[i] = 255
  for (const x of [3, 4]) src.set([0, 40, 211, 135], (13 * 6 + x) * 4)
  const out = fitIcon(src, 13, 9)
  assert.equal(out.length, 4096)
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    assert.deepEqual(pixel(out, x, y), y >= 8 && y < 24 ? [0, 40, 211, 135] : [0, 0, 0, 0])
  }
})

test('area reduction uses linear light and premultiplied alpha; no fringe from transparent green', () => {
  const src = new Uint8ClampedArray(64 * 64 * 4)
  for (let i = 0; i < src.length; i += 8) src.set([0, 0, 0, 255, 255, 255, 255, 255], i)
  src.set([200, 0, 0, 255, 0, 255, 0, 0, 200, 0, 0, 255, 0, 255, 0, 0])
  src.set(src.slice(0, 16), 64 * 4)
  const out = fitIcon(src, 64, 64)
  assert.deepEqual(pixel(out, 0, 0), [200, 0, 0, 128])
  assert.deepEqual(pixel(out, 31, 31), [188, 188, 188, 255])
})

test('a single pixel, thin lines and odd aspect ratios remain centered', () => {
  for (const [w, h] of [[1, 1], [1, 4096], [4096, 1], [27, 11], [13, 37]] as const) {
    const out = fitIcon(new Uint8ClampedArray(w * h * 4).fill(255), w, h)
    let weight = 0, x = 0, y = 0
    for (let i = 0; i < 1024; i++) {
      const alpha = out[i * 4 + 3]!
      weight += alpha
      x += (i % 32) * alpha
      y += (i >> 5) * alpha
    }
    assert(weight >= 32 * 255)
    assert.equal(x / weight, 15.5)
    assert.equal(y / weight, 15.5)
  }
  assert.throws(() => fitIcon(new Uint8ClampedArray(16), 2, 2), e => errorText(e, 'en').includes('transparent'))
})

test('import rejects disguised SVG and oversized pictures before native decode', async () => {
  const icon = (data: Uint8Array<ArrayBuffer>) => new File([data], 'icon.png', { type: 'image/png' })
  await assert.rejects(importIcon(icon(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))),
    e => errorText(e, 'en').includes('PNG'))
  const png = new Uint8Array(33)
  png.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])
  const header = new DataView(png.buffer)
  for (const [w, h] of [[4097, 1], [3000, 3000]] as const) {
    header.setUint32(16, w)
    header.setUint32(20, h)
    await assert.rejects(importIcon(icon(png)), e => errorText(e, 'en').includes('4096'))
  }
  // JPEG with a comment segment before the progressive SOF, and WebP VP8X.
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xfe, 0, 3, 0, 0xff, 0xc2, 0, 8, 8, 0, 30, 16, 1, 3])
  const webp = new Uint8Array([...Buffer.from('RIFF'), 22, 0, 0, 0, ...Buffer.from('WEBPVP8X'),
    10, 0, 0, 0, 0, 0, 0, 0, 0, 16, 0, 1, 0, 0])
  for (const bytes of [jpeg, webp])
    await assert.rejects(importIcon(icon(bytes)), e => errorText(e, 'en').includes('4096'))
  await assert.rejects(importIcon(icon(new Uint8Array(8 * 1024 * 1024 + 1))), e => errorText(e, 'en').includes('8 MiB'))
})
