import { writeSkillGroup, type DatIconChange } from '../skills/skillgrp.ts'
export type { DatIconChange } from '../skills/skillgrp.ts'

/** Icon-only callers cannot submit changes to the status column. */
export async function writeSkillIcons(input: Uint8Array, changes: readonly DatIconChange[]) {
  if (changes.some(c => c.field !== 'icon' && c.field !== 'icon_panel'))
    throw new TypeError('Invalid skill icon change')
  return writeSkillGroup(input,changes)
}
