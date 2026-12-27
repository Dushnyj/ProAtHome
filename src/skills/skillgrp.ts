import { createWorkspace, type Operation } from 'datelier/sdk'

export interface DatIconChange {
  readonly id: number
  readonly level: number
  readonly field: 'icon' | 'icon_panel'
  readonly before: string
  readonly after: string
}

export interface DatTriggerChange {
  readonly id: number
  readonly level: number
  readonly field: 'is_magic'
  readonly before: 0 | 1 | 3
  readonly after: 4
}

export type SkillGroupChange = DatIconChange | DatTriggerChange

const file = 'skillgrp.dat'
type Edit = Partial<Record<SkillGroupChange['field'], string | number>>
interface Target {
  where: { skill_id: number; skill_level: number }
  before: Edit
  after: Edit
}

// DATelier accepts one operation per physical key. Snapshot all slots before
// the first await: a caller may already be drafting the next set of edits.
function targets(changes: readonly SkillGroupChange[]) {
  const rows = new Map<string, Target>()
  for (const { id, level, field, before, after } of changes) {
    const trigger = field === 'is_magic'
    const valid = trigger ? (before === 0 || before === 1 || before === 3) && after === 4 :
      (field === 'icon' || field === 'icon_panel') && typeof before === 'string' && typeof after === 'string'
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(level) || level < 1 || !valid)
      throw new TypeError(trigger ? 'Invalid skill trigger change' : 'Invalid skill icon change')
    const key = id + ':' + level
    let row = rows.get(key)
    if (!row) {
      row = { where: { skill_id: id, skill_level: level }, before: {}, after: {} }
      rows.set(key, row)
    }
    if (Object.hasOwn(row.before, field)) throw new Error('Duplicate skill change: ' + key + ':' + field)
    row.before[field] = before
    if (after !== before) row.after[field] = after
  }
  return rows
}

/** No file handles. Validate even an unchanged slot; never rewrite a no-op DAT. */
export async function writeSkillGroup(input: Uint8Array, changes: readonly SkillGroupChange[]): Promise<Uint8Array> {
  const rows = targets(changes)
  const original = new Uint8Array(input)
  if (!rows.size) return original
  const sdk = createWorkspace([{ path: file, bytes: original, profile: 'skillgrp' }])
  const document = await sdk.open(file)
  const operations: Operation[] = []
  for (const [id, { where, before, after }] of rows) {
    const [row, duplicate] = document.select(where)
    if (!row) throw new Error('Missing skill rank: ' + id)
    if (duplicate) throw new Error('Ambiguous skill rank: ' + id)
    if (before.is_magic !== undefined && (row.is_debuff !== 0 || row.operate_type !== 1))
      throw new Error('Incompatible trigger rank: ' + id)
    for (const [field, expected] of Object.entries(before)) {
      if (row[field] !== expected) throw new Error('Stale skill field: ' + id + ':' + field)
    }
    if (Object.keys(after).length) operations.push({ id, file, kind: 'update', where, values: after })
  }
  if (!operations.length) return original

  // DATelier reopens the encoded file and checks CRC profile, row order and
  // every cell against its plan. Independently check the plan's exact scope.
  const { report, outputs } = await sdk.build({ version: 1, operations })
  const output = outputs[0]
  if (!report.ok || outputs.length !== 1 || output?.path !== file)
    throw new Error('Cannot build skillgrp.dat: ' + report.diagnostics.map(d => d.code).join(', '))
  const pending = new Set(operations.map(op => op.id))
  for (const change of report.changes) {
    const target = rows.get(change.operation)
    const { before, after, fields } = change
    if (!target || !pending.delete(change.operation) || change.file !== file || !before || !after ||
      before.skill_id !== target.where.skill_id || before.skill_level !== target.where.skill_level ||
      after.skill_id !== before.skill_id || after.skill_level !== before.skill_level ||
      fields.length !== Object.keys(target.after).length ||
      !Object.entries(target.before).every(([field, value]) => before[field] === value) ||
      !Object.entries(target.after).every(([field, value]) => fields.includes(field) && after[field] === value))
      throw new Error('Unexpected skillgrp.dat difference: ' + change.operation)
  }
  if (pending.size) throw new Error('Incomplete skillgrp.dat changes')
  return output.bytes
}
