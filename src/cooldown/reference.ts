import { failure } from '../messages.ts'
import { unzlibSync } from 'fflate'
import type { UtxPackage } from 'utx-engine'
import profile from '../../assets/cooldown/standard.json' with { type: 'json' }
import { frameBytes, levelBytes, originalHash, totalFrames, type manifest } from './profile.ts'

function unpack(data: string, stride: number) {
  const bytes = unzlibSync(Uint8Array.from(atob(data), c => c.charCodeAt(0)))
  if (profile.source !== originalHash || bytes.length !== stride * totalFrames)
    throw failure('Повреждён эталон перезарядки.', 'The cooldown reference is corrupt.')
  return bytes
}

const levels = unpack(profile.levels, levelBytes)
const pixels = unpack(profile.pixels, frameBytes)

export function standardFrame(frame: number) {
  return pixels.slice(frame * frameBytes, (frame + 1) * frameBytes)
}

export function sector(frame: number) {
  const start = frame * frameBytes
  return pixels.subarray(start, start + frameBytes)
}

// The SDK can preserve unchanged DXT blocks. Give it a new canvas, never the incoming
// blocks. Native bytes can only be reused in the same container under the same filename.
export function cleanCanvas(source: Uint8Array, pkg: UtxPackage, frames: ReturnType<typeof manifest>) {
  const native = pkg.container === profile.container
  const bytes = new Uint8Array(source)
  let standard = native
  for (const [i, info] of frames.entries()) {
    const { offset, length } = info.levels[0]!
    if (native) {
      const level = levels.subarray(i * length, (i + 1) * length)
      if (standard && level.some((byte, j) => byte !== source[offset + j])) standard = false
      bytes.set(level, offset)
    } else {
      // Plain Unreal: encode every level from clean RGBA through the SDK.
      bytes.fill(0, offset, offset + length)
    }
  }
  return { bytes, native, standard }
}
