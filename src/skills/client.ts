import { createWorkspace, type Cells, type Value } from 'datelier/sdk'
import { fold } from '../texture-links.ts'

/** One physical ID/rank, never an inferred class assignment. */
export interface ClientSkill {
  readonly id: number
  readonly level: number
  readonly nameRu: string
  readonly nameEn: string
  readonly icon: string
  readonly iconPanel: string
  readonly enchanted: boolean
  readonly enchantSkillLevel: number
  readonly enchantIcon: string
  readonly iconType: number
  readonly operateType: number
  readonly isMagic: number
  readonly isDebuff: boolean
  readonly castRange: number
  /** The optional animation table describes an ID, not a particular rank or exclusive ownership. */
  readonly hasNpcAnimation: boolean
}

function integer(row: Cells, field: string): number {
  const value = row[field]
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error('Invalid DAT integer: ' + field)
  return value
}

function flag(row: Cells, field: string) {
  const value = integer(row, field)
  if (value !== 0 && value !== 1) throw new Error('Invalid DAT flag: ' + field)
  return value === 1
}

function text(value: Value | undefined): string {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'text' in value) return value.text
  throw new Error('Invalid DAT text')
}

function names(rows: readonly Cells[]) {
  const result = new Map<string, string>()
  for (const row of rows) {
    const key = integer(row, 'id') + ':' + integer(row, 'level')
    if (result.has(key)) throw new Error('Duplicate skillname key: ' + key)
    result.set(key, text(row.name).replace(/\0+$/, '').trim())
  }
  return result
}

interface CompanionTables {
  readonly ru?: readonly Cells[]
  readonly en?: readonly Cells[]
  readonly npc?: readonly Cells[]
}

/** Kept separate from decoding so callers with detached DATelier cells need not reopen the files. */
export function joinSkillRows(rows: readonly Cells[], tables: CompanionTables = {}): ClientSkill[] {
  return assemble(rows, names(tables.ru ?? []), names(tables.en ?? []), animations(tables.npc ?? []))
}

function animations(rows: readonly Cells[]) {
  return new Set(rows.map(row => integer(row, 'skill_id')))
}

function assemble(rows: readonly Cells[], ru: ReadonlyMap<string, string>, en: ReadonlyMap<string, string>,
  animated: ReadonlySet<number>): ClientSkill[] {
  const seen = new Set<string>()
  return rows.map(row => {
    const id = integer(row, 'skill_id'), level = integer(row, 'skill_level')
    const key = id + ':' + level
    if (seen.has(key)) throw new Error('Duplicate skillgrp key: ' + key)
    seen.add(key)
    return {
      id, level, nameRu: ru.get(key) ?? '', nameEn: en.get(key) ?? '',
      icon: text(row.icon), iconPanel: text(row.icon_panel),
      enchanted: flag(row, 'enchanted'), enchantSkillLevel: integer(row, 'enchant_skill_level'),
      enchantIcon: text(row.enchant_icon), iconType: integer(row, 'icon_type'),
      operateType: integer(row, 'operate_type'), isMagic: integer(row, 'is_magic'),
      isDebuff: flag(row, 'is_debuff'), castRange: integer(row, 'cast_range'),
      hasNpcAnimation: animated.has(id),
    }
  })
}

/** Only explicitly supplied basenames; missing language files do not manufacture fallback names. */
export async function readSkills(files: ReadonlyMap<string, Uint8Array>): Promise<ClientSkill[]> {
  const selected = new Map<string, Uint8Array>()
  for (const [file, bytes] of files) {
    const path = fold(file)
    if (!['skillgrp.dat','skillname-ru.dat','skillname-e.dat','mobskillanimgrp.dat'].includes(path)) continue
    if (selected.has(path)) throw new Error('Duplicate DAT file: ' + path)
    selected.set(path, bytes)
  }
  if (!selected.has('skillgrp.dat')) throw new Error('Missing skillgrp.dat')
  // Drop descriptions and other large string fields before opening the next table.
  async function select(path: string) {
    const bytes = selected.get(path)
    if (!bytes) return []
    const doc = await createWorkspace([{ path, bytes }]).open(path)
    const cells = doc.select()
    if (cells.length !== doc.rowCount) throw new Error('Incomplete DAT: ' + path)
    return cells
  }
  const ru = names(await select('skillname-ru.dat'))
  const en = names(await select('skillname-e.dat'))
  const npc = animations(await select('mobskillanimgrp.dat'))
  return assemble(await select('skillgrp.dat'), ru, en, npc)
}
