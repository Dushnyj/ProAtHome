import { unzlibSync } from 'fflate'
import { failure } from '../messages.ts'
import { materials, type Material } from './material-index.ts'
import { groupReferences, previewPacks, referenceSpan, type PackScope } from './reference-layout.ts'
import type { ThemeGroup } from './settings.ts'
import { source } from './reference-source.ts'

const invalid = () => failure('Повреждены эталоны окон.', 'Invalid window reference data.')

export function unpack(data: string, records: readonly Material[]) {
  const raw = atob(data)
  const packed = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) packed[i] = raw.charCodeAt(i)
  const bytes = unzlibSync(packed)
  const slices = new Map<number, Uint8Array>()
  let offset = 0
  for (const record of records) {
    const end = offset + referenceSpan(record)
    slices.set(record.offset, bytes.subarray(offset, end))
    offset = end
  }
  if (offset !== bytes.length) throw invalid()
  return slices
}

const packs = groupReferences(materials)
const pending = new Map<string, Promise<void>>()
const ready = new Map<number, Uint8Array>()

function install(data: string, records: readonly Material[]) {
  // Publish only after validating the whole decoded pack.
  for (const [offset, bytes] of unpack(data, records)) ready.set(offset, bytes)
}

function load(name: string) {
  const existing = pending.get(name)
  if (existing) return existing
  const records = packs.get(name)
  const read = 'parts' in source && source.parts[name]
  if (!records || !read) throw invalid()
  const task = read().then(part => install(part.default, records)).catch(error => {
    pending.delete(name)
    throw error
  })
  pending.set(name, task)
  return task
}

// File operations need all the physical materials of that package, even when
// the user opened only a small HUD view or disabled parts of the theme.
export async function ensureThemePacks(scope: PackScope) {
  if ('single' in source) return
  const names = scope === 'hud' || scope === 'shortcuts' || scope === 'overview'
    ? previewPacks[scope]
    : [...packs.keys()].filter(name => scope === 'all' || packs.get(name)!.some(m => m.file === scope))
  await Promise.all(names.map(load))
}

export async function ensureThemeGroups(groups: readonly ThemeGroup[]) {
  if ('single' in source || !groups.length) return
  const names = [...packs].filter(([, records]) => records.some(m => groups.includes(m.group)))
  await Promise.all(names.map(([name]) => load(name)))
}

export function native(m: Material, level = 0) {
  if (!ready.size && 'single' in source) install(source.single, materials)
  const part = level === 0 ? m : m.mips?.[level - 1]
  if (!part) throw RangeError('Missing reference level: ' + m.path + ':' + level)
  const bytes = ready.get(m.offset)
  const start = part.offset - m.offset
  if (!bytes || start < 0 || start + part.length > bytes.length) throw invalid()
  return bytes.slice(start, start + part.length)
}
