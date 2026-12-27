import type { TextureInfo, UtxPackage } from 'utx-engine'
import type { Track } from './settings.ts'

// Asset identity is independent of the position of an export in the package.
// Neither the counter nor the 28px outer panel belongs to a highlight track.
export const highlightProfile = {
  silver: { prefix: 'ToggleEffect.ToggleEffect', digits: 3, count: 13, size: 32, visible: 32, format: 'RGBA8', fps: 9 },
  gold: { prefix: 'ToggleEffect.ToggleEffectG', digits: 3, count: 13, size: 32, visible: 32, format: 'RGBA8', fps: 9 },
  shot: { prefix: 'AutoShotItemWnd.ShotToggleEffect_', digits: 2, count: 13, size: 32, visible: 26, format: 'DXT3', fps: 8 },
  flash: { prefix: 'AutoShotItemWnd.shotactivate_', digits: 2, count: 10, size: 64, visible: 64, format: 'RGBA8', fps: 11 },
} as const

export function trackFrames(pkg: UtxPackage, track: Track): TextureInfo[] | undefined {
  const { prefix, digits, count, size, format } = highlightProfile[track]
  const stem = prefix.toLowerCase()
  const members = pkg.textures.filter(m => m.path.toLowerCase().startsWith(stem) && /^\d+$/.test(m.path.slice(stem.length)))
  if (members.length !== count) return
  const frames: TextureInfo[] = []
  const byName = new Map(members.map(m => [m.path.toLowerCase(), m]))
  for (let i = 1; i <= count; i++) {
    const m = byName.get(stem + String(i).padStart(digits, '0'))
    if (!m?.editable || m.width !== size || m.height !== size || m.format !== format ||
        m.emptyTailLevels || m.levels.length !== 1) return
    const l = m.levels[0]!
    if (l.width !== size || l.height !== size || l.length !== size * size * (format === 'DXT3' ? 1 : 4)) return
    frames.push(m)
  }
  return frames
}
