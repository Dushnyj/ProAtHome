import assert from 'node:assert/strict'
import test from 'node:test'
import { crc32 } from 'node:zlib'
import { decode, decodeApng, encode } from 'fast-png'
import { encodeAnimation } from '../tools/highlight/apng.ts'

function image(red: number, alpha: number) {
  const data = Uint8Array.of(red, 42, 18, alpha, 19, 122, 80, 255)
  return { data, png: encode({ width: 2, height: 1, data, channels: 4 }) }
}

test('Full-frame APNG loops, replaces even transparent pixels and keeps exact playback times', () => {
  const images = [image(23, 255), image(199, 100), image(10, 0)]
  for (const fps of [8, 9, 11]) {
    const encoded = encodeAnimation(images.map(({ png }, i) => ({ png, ticks: i === 2 ? 8 : 1 })), fps)
    const result = decodeApng(encoded, { checkCrc: true })
    assert.deepEqual([result.numberOfFrames, result.numberOfPlays, result.width, result.height], [3, 0, 2, 1])
    assert.deepEqual(result.frames.map(f => f.sequenceNumber), [0, 1, 3])
    assert.deepEqual(result.frames.map(f => [f.delayNumber, f.delayDenominator]), [[1, fps], [1, fps], [8, fps]])
    for (const [i, frame] of result.frames.entries()) assert.deepEqual(frame.data, images[i]!.data)
    assert.deepEqual(decode(encoded, { checkCrc: true }).data, images[0]!.data)
  }
})

test('Split IDAT streams survive muxing byte for byte without recompression', () => {
  const sample = image(32, 90)
  const png = Buffer.from(sample.png)
  const header = png.indexOf('IDAT')
  const data = png.subarray(header + 4, header + 4 + png.readUInt32BE(header - 4))
  const idat = (payload: Buffer) => {
    const size = Buffer.alloc(4), checksum = Buffer.alloc(4)
    size.writeUInt32BE(payload.length)
    const contents = Buffer.concat([Buffer.from('IDAT'), payload])
    checksum.writeUInt32BE(crc32(contents))
    return Buffer.concat([size, contents, checksum])
  }
  const split = Buffer.concat([png.subarray(0, header - 4), idat(data.subarray(0, 4)), idat(data.subarray(4)), png.subarray(-12)])
  const result = Buffer.from(encodeAnimation([{ png, ticks: 1 }, { png: split, ticks: 1 }], 9))
  const payloads: Buffer[] = []
  for (let at = 8; at < result.length;) {
    const size = result.readUInt32BE(at)
    if (result.toString('ascii', at + 4, at + 8) === 'fdAT') payloads.push(result.subarray(at + 12, at + 8 + size))
    at += size + 12
  }
  assert.deepEqual(Buffer.concat(payloads), data)
  assert.deepEqual(decodeApng(result, { checkCrc: true }).frames[1]!.data, sample.data)
})

test('Reject invalid timing, non-RGBA8, broken PNGs, nested animations and inconsistent dimensions', () => {
  const { png, data } = image(100, 255)
  const frame = { png, ticks: 1 }
  assert.throws(() => encodeAnimation([], 8))
  for (const n of [0, -1, 1.5, 65536, Infinity, NaN]) {
    assert.throws(() => encodeAnimation([frame], n))
    assert.throws(() => encodeAnimation([{ png, ticks: n }], 8))
  }
  const broken = png.slice()
  broken[broken.length - 13] = broken[broken.length - 13]! ^ 1
  for (const bad of [broken, png.subarray(1), png.subarray(0, -1), png.subarray(0, -12),
    encodeAnimation([frame, frame], 8),
    encode({ width: 1, height: 2, data, channels: 4 }),
    encode({ width: 2, height: 1, data: data.slice(0, 6), channels: 3 }),
  ]) assert.throws(() => encodeAnimation([frame, { png: bad, ticks: 1 }], 9))
})
