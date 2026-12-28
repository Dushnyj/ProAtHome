import { Buffer } from 'node:buffer'
import { createUtx, type TextureSource } from 'utx-engine'

// Synthetic client package for integration tests. No game files on disk.
export function gamePackage(filename: string, textures: readonly TextureSource[]): Uint8Array<ArrayBuffer> {
  const { bytes } = createUtx(filename, textures)
  const key = [...filename.toLowerCase()].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) & 255
  // The SDK's standalone Unreal trailer and the test client's opaque footer
  // are mutually exclusive. Neither contributes to object offsets.
  const trailer = Buffer.from('\x0cSafePackage\0', 'ascii')
  if (!trailer.equals(bytes.subarray(-trailer.length))) throw Error('Unexpected SDK package trailer')
  return new Uint8Array(Buffer.concat([
    Buffer.from('GamekitData121', 'utf16le'),
    bytes.subarray(0, -trailer.length).map(byte => byte ^ key),
    Buffer.alloc(20, 0x5a),
  ]))
}

const i32 = (n: number) => {
  const b = Buffer.alloc(4)
  b.writeInt32LE(n)
  return [...b]
}
const compact = (n: number) => n < 64 ? [n] : [64 | (n & 63), n >> 6]
const ascii = (s: string) => [s.length + 1, ...Buffer.from(s, 'ascii'), 0]

// Independent small Unreal package used by low-level parser tests.
export function fixture() {
  const filename = 'Sample.utx'
  const names = ['None', 'Core', 'Class', 'Package', 'Engine', 'Texture', 'Group', 'Tile',
    'Format', 'UBits', 'VBits', 'USize', 'VSize', 'Alt']
  const table = names.flatMap(s => [...ascii(s), ...i32(0)])
  const first = 64 + table.length
  const body: number[] = [0]
  const imports = [
    1, 3, ...i32(0), 1, 1, 3, ...i32(0), 4, // Core and Engine
    1, 2, ...i32(-1), 3, 1, 2, ...i32(-2), 5, // Package and Texture
  ]
  const exports = [0x83, 0, ...i32(0), 6, ...i32(0), 1, ...compact(first)]
  const offsets: number[] = []
  const starts: number[] = []
  const entries: number[] = []
  for (const name of [7, 13]) {
    const start = first + body.length
    starts.push(start)
    body.push(8, 1, 3, 9, 1, 3, 10, 1, 3, 11, 0x22, ...i32(8), 12, 0x22, ...i32(8), 0)
    body.push(...new Array<number>(36).fill(0), 1, ...ascii('test'), 0, 0, ...i32(0), 2)
    for (const bits of [3, 2]) {
      const size = bits === 3 ? 32 : 8
      const offset = first + body.length + 5
      offsets.push(offset + 28)
      body.push(...i32(offset + size), size, ...new Array<number>(size).fill(0),
        ...i32(1 << bits), ...i32(1 << bits), bits, bits)
    }
    entries.push(exports.length)
    exports.push(0x84, 0, ...i32(1), name, ...i32(0), ...compact(first + body.length - start), ...compact(start))
  }

  const im = first + body.length
  const ex = im + imports.length
  const header = [
    0xc1, 0x83, 0x2a, 0x9e, 123, 0, 37, 0, ...i32(1),
    ...i32(names.length), ...i32(64), ...i32(3), ...i32(ex), ...i32(4), ...i32(im),
    ...new Array<number>(16).fill(0), ...i32(1), ...i32(3), ...i32(names.length),
  ]
  const bytes = Buffer.concat([
    Buffer.from('GamekitData121', 'utf16le'),
    Buffer.from([...header, ...table, ...body, ...imports, ...exports].map(b => b ^ 0x11)), // Sample.utx
    Buffer.alloc(20, 0x5a),
  ])
  return { filename, bytes, offsets, starts, ex, entries }
}
