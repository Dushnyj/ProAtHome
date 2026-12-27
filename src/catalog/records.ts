import type { Cells, Value } from 'datelier/sdk'
import type { RecordAddress, ResourceFile } from './model.ts'
import { fold } from './links.ts'

function canonical(value: Value): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a],[b]) => a.localeCompare(b)))
  }
  return value
}

// File-local keys are typed, never joined with dots or guessed from the row number.
function rowKey(keys: readonly string[], fields: Cells) {
  if (!keys.length || keys.length !== Object.keys(fields).length || keys.some(k => !Object.hasOwn(fields, k))) return
  return JSON.stringify(keys.map(k => canonical(fields[k]!)))
}

function relation({ file, key }: RecordAddress) {
  const num = (...parts: (Value | undefined)[]) => parts.every(p => typeof p === 'number') ? parts.join(':') : undefined
  switch (file.profile) {
    case 'skillname': return num(1, key.id, key.level)
    case 'skillgrp': return num(1, key.skill_id, key.skill_level)
    case 'itemname': case 'armorgrp': case 'weapongrp': case 'etcitemgrp': return num(2, key.id)
    case 'npcname': return num(3, key.id)
    case 'npcgrp': return num(3, key.tag)
    default: return
  }
}

const isName = (row: RecordAddress) => ['skillname','itemname','npcname'].includes(row.file.profile!)

export function recordIndex(files: ResourceFile[], rows: RecordAddress[]) {
  const groups = new Map<string, RecordAddress[]>()
  for (const row of rows) {
    const id = relation(row)
    if (!id) continue
    const values = groups.get(id)
    if (values) values.push(row)
    else groups.set(id, [row])
  }
  const sources = new Map(files.map(f => [fold(f.path), f]))
  // Full row indexes are needed only for a table explicitly queried by the host.
  const indexes = new Map<ResourceFile, Map<string, RecordAddress[]>>()
  return {
    names(row: RecordAddress): readonly RecordAddress[] {
      const key = relation(row)
      return key ? groups.get(key)?.filter(r => isName(r) && !!r.label) ?? [] : []
    },
    peers(row: RecordAddress): readonly RecordAddress[] {
      const key = relation(row)
      return key ? groups.get(key)?.filter(r => r !== row && (isName(row) || isName(r))) ?? [] : []
    },
    findRows(path: string, key: Cells): readonly RecordAddress[] {
      const file = sources.get(fold(path.replaceAll('\\','/')))
      if (!file?.keys) return []
      const id = rowKey(file.keys, key)
      if (!id) return []
      let index = indexes.get(file)
      if (!index) {
        index = new Map()
        for (const row of rows) {
          if (row.file !== file) continue
          const k = rowKey(file.keys, row.key)
          if (k === undefined) continue
          const existing = index.get(k)
          if (existing) existing.push(row)
          else index.set(k, [row])
        }
        indexes.set(file, index)
      }
      return index.get(id) ?? []
    },
  }
}
