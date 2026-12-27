import type { UtxPackage } from 'utx-engine'
import { failure } from '../messages.ts'
import { states, type State } from './settings.ts'

export const filename = 'L2UI.utx'
export const originalHash = 'b9b4e1640f5c1c75c3fab998448e2ef396258a05af1601ad36bfb76f41449739'
export const fileSize = 10264993
export const frameBytes = 32 * 32 * 4
export const levelBytes = 1024

export const paths: Readonly<Record<State, string>> = Object.freeze({
  normal: 'Nwindow.Normal',
  target: 'Nwindow.Target',
  attack: 'Nwindow.attack',
})

export function manifest(pkg: UtxPackage) {
  return states.map(state => {
    const path = paths[state]
    const matches = pkg.textures.filter(t => t.path.toLowerCase() === path.toLowerCase())
    const t = matches[0]
    if (matches.length !== 1 || !t?.editable || t.format !== 'DXT5' || t.width !== 32 || t.height !== 32 ||
        t.levels.length !== 1 || t.levels[0]!.length !== levelBytes || t.emptyTailLevels) {
      throw failure('Несовместимый индикатор в L2UI.utx: ' + path, 'Incompatible indicator in L2UI.utx: ' + path)
    }
    return t
  })
}
