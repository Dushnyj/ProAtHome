import { failure } from '../messages.ts'
import type { UtxPackage } from 'utx-engine'

export const originalHash = '23edae69079c300029b79e3c71e52de7401b72b1ef9e48e968f6908f6e74d128'
export const steps = 360
export const totalFrames = steps + 9
export const frameBytes = 32 * 32 * 4
export const levelBytes = 1024
export const filename = 'L2_SkillTime.utx'
export const targets = Array.from({ length: totalFrames }, (_, frame) => frame < steps
  ? 'Rotation_Type.cooltime' + frame
  : 'CooltimeEnd.CooltimeEnd' + String(frame - steps + 1).padStart(3, '0'))

export function manifest(pkg: UtxPackage) {
  const members = pkg.textures.filter(t => /^(Rotation_Type\.cooltime|CooltimeEnd\.CooltimeEnd)\d+$/i.test(t.path))
  if (members.length !== targets.length) throw failure(
    'В L2_SkillTime.utx ожидаются 360 кадров прогресса и 9 кадров готовности.',
    'Expected 360 progress frames and 9 readiness frames in L2_SkillTime.utx.')
  const names = new Map(members.map(t => [t.path.toLowerCase(), t]))
  return targets.map(path => {
    const t = names.get(path.toLowerCase())
    if (!t || !t.editable || t.format !== 'DXT3' || t.width !== 32 || t.height !== 32 ||
      t.levels.length !== 1 || t.levels[0]!.length !== levelBytes || t.emptyTailLevels) {
      throw failure(
        'Несовместимый кадр перезарядки: ' + path + '. Ожидается DXT3, 32 × 32, один MIP.',
        'Incompatible cooldown frame: ' + path + '. Expected DXT3, 32 × 32, one MIP.')
    }
    return t
  })
}
