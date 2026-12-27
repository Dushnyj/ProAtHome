import test from 'node:test'
import assert from 'node:assert/strict'
import { Reader, UtxError } from 'utx-engine/native'

test('UE2 signed compact indices: boundaries, sign and five bytes', () => {
  const reader = new Reader(Uint8Array.of(
    0, 0x3f, 0xbf, 0x40, 1, 0xc1, 1, 0x7f, 0xff, 0xff, 0xff, 0x0f,
  ))
  assert.deepEqual(Array.from({ length: 6 }, () => reader.index()), [0, 63, -63, 64, -65, 2147483647])
  assert.equal(reader.remaining, 0)
})

test('truncated, invalid compact indices and out-of-scope reads fail closed', () => {
  for (const bad of [[64], [0x80], [64, 0], [64, 128, 128, 128, 0x10]]) {
    assert.throws(() => new Reader(Uint8Array.from(bad)).index(), UtxError)
  }
  const bytes = Uint8Array.of(0xff, 1, 0, 0, 0, 0xff)
  const reader = new Reader(bytes.subarray(1), 0, 4)
  assert.equal(reader.i32(), 1)
  assert.throws(() => reader.u8(), UtxError)
  assert.throws(() => reader.skip(-1), UtxError)
})
