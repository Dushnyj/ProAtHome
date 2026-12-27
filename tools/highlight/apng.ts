import { crc32 } from 'node:zlib'

const signature = Buffer.from('89504e470d0a1a0a', 'hex')
const rgba8 = Buffer.of(8, 6, 0, 0, 0) // 8 bits, RGBA, deflate, adaptive filtering, no interlace
const colorChunks = new Set(['sRGB', 'gAMA', 'cHRM', 'iCCP', 'cICP'])

function chunk(type: string, data: Buffer) {
  const out = Buffer.allocUnsafe(data.length + 12)
  out.writeUInt32BE(data.length)
  out.write(type, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4)
  return out
}

// Input is one complete canvas PNG. Each frame has its own zlib stream,
// possibly split across multiple IDAT chunks. No pixels are re-encoded.
function unpack(png: Uint8Array) {
  const bytes = Buffer.from(png.buffer, png.byteOffset, png.byteLength)
  if (!bytes.subarray(0, 8).equals(signature)) throw Error('Invalid PNG signature')
  const profile: Buffer[] = [], data: Buffer[] = []
  let ended = false
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(at)
    const type = bytes.toString('latin1', at + 4, at + 8)
    const end = at + length + 8
    if (end + 4 > bytes.length || crc32(bytes.subarray(at + 4, end)) !== bytes.readUInt32BE(end))
      throw Error('Truncated or corrupt PNG chunk: ' + type)
    if (at === 8) {
      if (type !== 'IHDR' || length !== 13 || !bytes.readUInt32BE(16) || !bytes.readUInt32BE(20) ||
          !bytes.subarray(24, end).equals(rgba8)) throw Error('Expected non-interlaced RGBA8 PNG')
    } else if (type === 'IDAT') {
      if (ended) throw Error('Non-consecutive PNG data')
      data.push(bytes.subarray(at + 8, end))
    } else if (type === 'IEND') {
      if (length || end + 4 !== bytes.length || !data.some(part => part.length)) throw Error('Invalid PNG end')
      return { header: bytes.subarray(16, 29), profile: Buffer.concat(profile), data: Buffer.concat(data) }
    } else {
      if (data.length) ended = true
      if (colorChunks.has(type)) profile.push(bytes.subarray(at, end + 4))
      else if (/^[A-Z]|^(acTL|fcTL|fdAT|tRNS)$/.test(type)) throw Error('Unsupported PNG chunk: ' + type)
    }
    at = end + 4
  }
  throw Error('Incomplete PNG frame')
}

function duration(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw RangeError('APNG timing requires positive 16-bit integers')
  return n
}

export function encodeAnimation(frames: readonly { png: Uint8Array; ticks: number }[], ticksPerSecond: number): Uint8Array {
  if (!frames.length) throw Error('Animation requires a frame')
  const rate = duration(ticksPerSecond)
  const first = unpack(frames[0]!.png)
  const control = Buffer.alloc(8)
  control.writeUInt32BE(frames.length) // number of plays remains zero: loop forever
  const parts = [signature, chunk('IHDR', first.header), first.profile, chunk('acTL', control)]
  let sequence = 0
  for (const [i, frame] of frames.entries()) {
    const current = i ? unpack(frame.png) : first
    if (!current.header.equals(first.header) || !current.profile.equals(first.profile))
      throw Error('Frame ' + i + ': PNG dimensions or color profile do not match')
    // Full canvas at (0,0), dispose NONE, blend SOURCE: clear any previous glow.
    const fc = Buffer.alloc(26)
    fc.writeUInt32BE(sequence++)
    first.header.copy(fc, 4, 0, 8)
    fc.writeUInt16BE(duration(frame.ticks), 20)
    fc.writeUInt16BE(rate, 22)
    parts.push(chunk('fcTL', fc))
    if (i === 0) parts.push(chunk('IDAT', current.data))
    else {
      const prefix = Buffer.alloc(4)
      prefix.writeUInt32BE(sequence++)
      parts.push(chunk('fdAT', Buffer.concat([prefix, current.data])))
    }
  }
  parts.push(chunk('IEND', Buffer.alloc(0)))
  return Buffer.concat(parts)
}
