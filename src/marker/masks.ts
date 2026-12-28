import { unzlibSync } from 'fflate'
import artwork from '../../assets/marker/artwork.json' with { type: 'json' }
import { markerDraftSide, markerSide } from './profile.ts'
import type { MarkerPreset, MarkerSettings } from './settings.ts'

type Preset = Exclude<MarkerPreset, 'standard'>
type Shape = 'ring' | 'arrows'
type Masks = Record<Shape, string>
type Lazy = { draft: Masks; load: () => Promise<Masks> }

// Only the web build supplies lazy originals. The player-facing UTX encoder
// is synchronous and must never accidentally upscale a thumbnail.
const sources: Record<Preset, Masks | Lazy> = artwork
const originals = new Map<Preset, Masks>()
export async function prepareMarker(settings: MarkerSettings | null) {
  if (!settings || settings.preset === 'standard') return
  const preset = settings.preset
  const source = sources[preset]
  if ('load' in source && !originals.has(preset)) originals.set(preset, await source.load())
}

function unpack(src: string) {
  return unzlibSync(Uint8Array.from(atob(src), c => c.charCodeAt(0)))
}

// Downsample the full-resolution masks by area for the preview. Never
// rescale that preview for writing.
function plate(src: string, side: number) {
  const values = unpack(src)
  const scale = Math.sqrt(values.length) / side
  if (!Number.isInteger(scale) || scale < 1) throw Error('Invalid marker mask scale')
  const result = new Float32Array(side * side)
  for (let y = 0, index = 0; y < side; y++) for (let x = 0; x < side; x++, index++) {
    let light = 0
    for (let v = 0; v < scale; v++) {
      const row = ((y * scale + v) * side + x) * scale
      for (let u = 0; u < scale; u++) light += values[row + u]!
    }
    result[index] = light / (255 * scale * scale)
  }
  return result
}

export function mask(preset: Preset, part: Shape, side: number) {
  const source = sources[preset]
  if (!('draft' in source)) return plate(source[part], side)
  if (side !== markerDraftSide) {
    const full = originals.get(preset)
    if (!full) throw Error('Marker artwork is not ready: ' + preset)
    return plate(full[part], side)
  }
  const planes = unpack(source.draft[part])
  const count = side * side
  if (planes.length !== 2 * count) throw Error('Invalid marker draft size: ' + preset)
  const divisor = 255 * (markerSide(part) / side) ** 2
  const values = new Float32Array(count)
  for (let i = 0; i < count; i++) values[i] = (planes[i]! | (planes[i + count]! << 8)) / divisor
  return values
}
