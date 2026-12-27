import type { TextureInfo, UtxPackage } from 'utx-engine'
import { macroSlotCount } from './settings.ts'

export const macroCount = macroSlotCount
export const macroSize = 32
export const macroBytes = macroSize * macroSize / 2

// MacroIcon1 and MacroIcon10 are different exports. Never address a slot by
// the enumeration order: the first export in the reference is not slot #1.
export function macroTextures(pkg: UtxPackage): TextureInfo[] | undefined {
  const found = pkg.textures.filter(t => /^MacroWnd\.MacroIcon\d+$/i.test(t.path))
  if (found.length !== macroCount) return
  const paths = new Map(found.map(t => [t.path.toLowerCase(), t]))
  const icons: TextureInfo[] = []
  for (let slot = 1; slot <= macroCount; slot++) {
    const t = paths.get('macrownd.macroicon' + slot)
    if (!t?.editable || t.format !== 'DXT1' || t.width !== macroSize || t.height !== macroSize ||
        t.levels.length !== 1 || t.emptyTailLevels) return
    const level = t.levels[0]!
    if (level.width !== macroSize || level.height !== macroSize || level.length !== macroBytes) return
    icons.push(t)
  }
  return icons
}
