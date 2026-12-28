import type { Cells } from 'datelier/sdk'
import type { GameLanguage } from '../game-language.ts'
import { messageById } from './catalogue.ts'
import type { MessageRule } from './presets.ts'

const rgb = ['colorR', 'colorG', 'colorB']
const chat = ['message', 'messageMode']
const hud = ['position', 'duration', 'speed', 'subMessage', 'subMessageMode']
const components = [rgb, chat, hud]
const writable = new Set(components.flat())

export interface MessageChange {
  readonly id: number
  readonly values: Cells
}

export function conflict(id: number, field: string): never {
  throw new Error('SystemMsg #' + id + ': ' + field)
}

export function indexRows(rows: Cells[]) {
  const index = new Map<number, Cells>()
  for (const row of rows) {
    const id = row.id
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0) throw new Error('Invalid SystemMsg ID')
    if (index.has(id)) conflict(id, 'duplicate ID')
    index.set(id, row)
  }
  return index
}

export function same(a: Cells, b: Cells, fields: string[]) {
  return fields.every(key => a[key] === b[key])
}

function copyDelta(values: Cells, row: Cells, target: Cells, fields: string[]) {
  for (const key of fields) if (row[key] !== target[key]) values[key] = target[key]!
}

function color(hex: string) {
  const n = parseInt(hex.slice(1),16)
  return { colorR:n >> 16, colorG:(n >> 8) & 255, colorB:n & 255 }
}

const needsUnicode = (text: string) => /[^\u0000-\u00ff]/.test(text)

// Every rule comes from the curated generator, never an arbitrary Cells
// payload. Compare whole components: do not merge two different RGB colors.
export function planMessages(rows: Cells[], lang: GameLanguage, rules: readonly MessageRule[]) {
  const index = indexRows(rows)
  const changes: MessageChange[] = []
  for (const { id, color: tint, message, screen } of rules) {
    const entry = messageById(id)
    const row = index.get(id)
    if (!row || !entry?.editable) conflict(id, 'missing or protected')
    if (row.type !== entry.type || row.group !== entry.group) conflict(id, 'routing changed')
    if (row.message !== entry.original[lang] && row.message !== message) conflict(id, 'unexpected message')
    const values: Cells = {}
    if (tint) {
      const target = color(tint)
      if (!same(row, color(entry.color), rgb) && !same(row, target, rgb)) conflict(id, 'color changed')
      copyDelta(values, row, target, rgb)
    }
    if (message !== undefined && message !== row.message) {
      values.message = message
      if (row.messageMode === 'a' && needsUnicode(message)) values.messageMode = 'u'
    }
    if (screen !== undefined) {
      const stock = entry.native
      const original = {
        position:stock?.position ?? 0, duration:stock?.duration ?? 0, speed:stock?.speed ?? 0,
        subMessage:stock?.[lang] ?? '', subMessageMode:row.subMessageMode!,
      }
      const target = screen === false ? { ...original, position:0 } : {
        position:screen.position, duration:screen.duration, speed:screen.speed, subMessage:screen.text,
        subMessageMode:needsUnicode(screen.text) ? 'u' : row.subMessageMode!,
      }
      if (!same(row, original, hud) && !same(row, target, hud)) conflict(id, 'screen changed')
      copyDelta(values, row, target, hud)
    }
    if (Object.keys(values).length) changes.push({id,values})
  }
  return changes
}

// A launcher can replace the table or a user can edit a different field
// while a profile is installed. Strip only complete, proven components of
// the previous build. Never apply an old file wholesale to a new version.
export function reversePlan(base: Cells[], installed: Cells[], current: Cells[]) {
  if (base.length !== installed.length) throw new Error('SystemMsg history: row count changed')
  const rows = indexRows(current)
  const changes: MessageChange[] = []
  for (const [i, before] of base.entries()) {
    const after = installed[i]!
    const id = before.id
    if (typeof id !== 'number' || id !== after.id) throw new Error('SystemMsg history: ID changed')
    const fields = Object.keys(before).filter(key => before[key] !== after[key])
    if (!fields.length) continue
    const row = rows.get(id)
    if (!row || !messageById(id)?.editable || fields.some(k => !writable.has(k)) ||
        !same(before, row, ['group','type'])) conflict(id, 'invalid previous edit')
    const values: Cells = {}
    for (const keys of components) {
      if (same(before, after, keys) || same(row, before, keys)) continue
      if (!same(row, after, keys)) conflict(id, 'external edit: ' + keys[0])
      copyDelta(values, row, before, keys)
    }
    if (Object.keys(values).length) changes.push({id,values})
  }
  return changes
}
