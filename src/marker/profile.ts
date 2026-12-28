import type { UtxPackage } from 'utx-engine'
import { FILE_FOOTER_BYTES, FILE_PREFIX_BYTES } from 'utx-engine/native'
import { failure } from '../messages.ts'
import { markerParts, type MarkerPart } from './settings.ts'

export const filename = 'GamekitEffectsTextures.utx'
export const originalHash = '024087252404292304eaa7af1fd5545be125d3c275d15b1ad57715cbad66ecfa'
export const markerDraftSide = 128
export const markerSide = (part: MarkerPart) => part === 'ring' ? 512 : 256
export const pixelBytes = markerParts.reduce((n, k) => n + markerSide(k) ** 2 * 4, 0)
export const paths: Record<MarkerPart, string> = {
  ring: 'etc.fx_m_t0150', arrows: 'etc.fx_m_t0151', glow: 'etc.fx_m_t0152', flash: 'etc.fx_m_t0153',
}
export const levelSize = (side: number) => Math.ceil(side / 4) ** 2 * 8

// The directory can move when the client adds unrelated effects. Bind each
// level by texture path and mip index, never by its position in the stock file.
export function manifest(pkg: UtxPackage, byteLength: number) {
  const invalid = () => failure('Несовместимая структура метки в ' + filename + '.', 'Unsupported movement marker layout in ' + filename + '.')
  if (pkg.container !== 'GamekitData121' || pkg.version !== 123 || pkg.licensee !== 37) throw invalid()
  const chain = markerParts.flatMap(part => {
    const side = markerSide(part)
    const matches = pkg.textures.filter(m => m.path.toLowerCase() === paths[part].toLowerCase())
    const m = matches[0]
    if (matches.length !== 1 || !m?.editable || m.format !== 'DXT1' || m.width !== side || m.height !== side ||
        m.levels.length !== Math.log2(side) + 1 || m.emptyTailLevels) throw invalid()
    return m.levels.map((l, level) => {
      const size = side >> level
      if (l.width !== size || l.height !== size || l.length !== levelSize(size) ||
          !Number.isSafeInteger(l.offset) || l.offset < FILE_PREFIX_BYTES + 64 ||
          l.offset + l.length > byteLength - FILE_FOOTER_BYTES) throw invalid()
      return { part, level, path: m.path, ...l }
    })
  })
  let end = 0
  for (const { offset, length } of [...chain].sort((a, b) => a.offset - b.offset)) {
    if (offset < end) throw invalid()
    end = offset + length
  }
  return chain
}
