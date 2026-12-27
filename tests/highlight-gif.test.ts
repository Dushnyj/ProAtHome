import assert from 'node:assert/strict'
import test from 'node:test'
import { encode } from 'fast-png'
import { encodeAnimation } from '../tools/highlight/apng.ts'
import { encodeGif } from '../tools/highlight/gif.ts'

// Read a proof GIF independently of the encoder, including dictionary width
// transitions and clear codes. No browser, image library or disk outputs.
function readGif(input: Uint8Array) {
  const b = Buffer.from(input)
  assert.equal(b.toString('ascii', 0, 6), 'GIF89a')
  const width = b.readUInt16LE(6), height = b.readUInt16LE(8)
  assert.equal(b[10]! & 135, 135)
  let pos = 13 + 3 * 256
  assert.equal(b.toString('ascii', pos + 3, pos + 14), 'NETSCAPE2.0')
  assert.deepEqual([...b.subarray(pos + 14, pos + 19)], [3, 1, 0, 0, 0])
  pos += 19
  const frames: Buffer[] = [], delays: number[] = []
  while (b[pos] !== 59) {
    assert.deepEqual([...b.subarray(pos, pos + 4)], [33, 249, 4, 4])
    delays.push(b.readUInt16LE(pos + 4))
    pos += 8
    assert.equal(b[pos], 44)
    assert.equal(b.readUInt32LE(pos + 1), 0)
    assert.equal(b.readUInt16LE(pos + 5), width)
    assert.equal(b.readUInt16LE(pos + 7), height)
    assert.equal(b[pos + 9], 0)
    assert.equal(b[pos + 10], 8)
    pos += 11
    const stream: number[] = []
    while (b[pos]) {
      const n = b[pos++]!
      stream.push(...b.subarray(pos, pos + n)); pos += n
    }
    pos++
    const table = Array.from({ length: 256 }, (_, i) => [i])
    const pixels: number[] = []
    let bit = 0, size = 9, prev: number[] = []
    for (;;) {
      assert(bit + size <= stream.length * 8, 'Missing end of image')
      let code = 0
      for (let i = 0; i < size; i++, bit++) code |= ((stream[bit >> 3]! >> (bit & 7)) & 1) << i
      if (code === 256) { table.length = 258; prev = []; size = 9; continue }
      if (code === 257) break
      const entry = code === table.length ? [...prev, prev[0]!] : table[code]
      assert(entry)
      if (prev.length && table.length < 4096) table.push([...prev, entry[0]!])
      if (table.length === 2 ** size && size < 12) size++
      for (const id of entry) pixels.push(...b.subarray(13 + id * 3, 16 + id * 3), 255)
      prev = entry
    }
    assert.equal(pixels.length, width * height * 4)
    frames.push(Buffer.from(pixels))
  }
  assert.equal(pos + 1, b.length)
  return { width, height, frames, delays }
}

test('GIF proof: one global palette, exact frame order, infinite loop and accumulated timing including the flash hold', () => {
  for (const fps of [8, 9, 11]) {
    const source = Array.from({ length: fps === 11 ? 10 : 13 }, (_, i) => ({
      png: encode({ width: 1, height: 1, channels: 4, data: Uint8Array.of(i, 22, 33, 255) }),
      ticks: fps === 11 && i === 5 ? 9 : 1,
    }))
    const { delays, frames } = readGif(encodeGif(encodeAnimation(source, fps)))
    assert.equal(frames.length, source.length)
    let elapsed = 0, ticks = 0
    for (const [i, frame] of frames.entries()) {
      assert.deepEqual([...frame], [i, 22, 33, 255])
      elapsed += delays[i]!
      ticks += source[i]!.ticks
      assert.equal(elapsed, Math.round(100 * ticks / fps))
    }
  }
})

test('GIF proof: arbitrary LZW resets and sub-block boundaries preserve a 256-color frame exactly', () => {
  const data = Buffer.alloc(271 * 120 * 4)
  let seed = 41
  for (let i = 0; i < data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data.set([seed >>> 24, 193, 128, 255], i)
  }
  const png = encode({ width: 271, height: 120, channels: 4, data })
  const result = readGif(encodeGif(encodeAnimation([{ png, ticks: 1 }], 8)))
  assert.deepEqual([result.width, result.height], [271, 120])
  assert.deepEqual(result.frames[0], data)
})

test('GIF proof: mixed-color frames are deterministic, with no palette flicker on fixed content', () => {
  const make = (blue: number) => {
    const data = Buffer.alloc(512 * 4)
    for (let i = 0; i < 512; i++) data.set([i % 256, i >> 1, i < 256 ? 5 : blue, 255], i * 4)
    return { png: encode({ width: 32, height: 16, channels: 4, data }), ticks: 1 }
  }
  const apng = encodeAnimation([make(111), make(255)], 9)
  const gif = encodeGif(apng)
  assert.deepEqual(encodeGif(apng), gif)
  const { frames } = readGif(gif)
  assert.deepEqual(frames[0]!.subarray(0, 1024), frames[1]!.subarray(0, 1024))
  assert.notDeepEqual(frames[0], frames[1])
  const png = encode({ width: 1, height: 1, channels: 4, data: Uint8Array.of(0, 0, 0, 0) })
  assert.throws(() => encodeGif(encodeAnimation([{ png, ticks: 1 }], 9)), /opaque/i)
})
