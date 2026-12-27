import { openUtx } from 'utx-engine'
import { filename } from '../../src/cooldown/profile.ts'
import { trackFrames } from '../../src/highlight/profile.ts'
import { failure } from '../../src/messages.ts'

// An earlier studio build could change ToggleEffectG. During a new Apply
// these levels must stay exactly as installed, even when removing the last
// editable effect. The rollback journal keeps the complete original file.
export function skillBase(backup: Uint8Array, installed: Uint8Array) {
  const source = openUtx(filename, backup)
  const current = openUtx(filename, installed)
  const before = trackFrames(source, 'gold'), after = trackFrames(current, 'gold')
  if (!before && !after) return backup
  const incompatible = () => failure('Изменилась структура L2_SkillTime.utx.', 'The L2_SkillTime.utx layout changed.')
  if (!before || !after || source.container !== current.container || backup.length !== installed.length) throw incompatible()
  let base = backup
  for (const [i, frame] of before.entries()) {
    const { offset, length } = frame.levels[0]!
    const live = after[i]!.levels[0]!
    if (offset !== live.offset || length !== live.length) throw incompatible()
    const bytes = installed.subarray(offset, offset + length)
    if (bytes.every((value, j) => value === backup[offset + j])) continue
    if (base === backup) base = new Uint8Array(backup)
    base.set(bytes, offset)
  }
  return base
}
