/** Unreal object references are not filesystem paths. A qualified reference may never
 * fall back to another package or a different group, even if its leaf is unique. */
export type Reason = 'syntax' | 'package-missing' | 'package-ambiguous' | 'package-unavailable' |
  'object-missing' | 'object-ambiguous' | 'object-unavailable'
export interface Resolution<T> {
  readonly status: 'invalid' | 'missing' | 'unavailable' | 'ambiguous' | 'exact' | 'unique'
  readonly reason?: Reason
  readonly target?: T
  readonly candidates: readonly T[]
  readonly packages: readonly string[]
}
interface ObjectName { path: string; issue?: string | undefined }
interface Package<T> extends ObjectName { name: string; textures: readonly T[] }
export const fold = (s: string) => s.normalize('NFC').toLowerCase()

export function parseReference(value: string) {
  if (value.length > 4096 || /[\u0000-\u001f\u007f]/.test(value)) return
  const wrapper = /^(?:Engine\.)?Texture'([^']+)'$/i.exec(value)
  const ref = wrapper ? wrapper[1]! : value
  const dot = ref.indexOf('.')
  const name = ref.slice(0, dot)
  const path = ref.slice(dot + 1)
  if (dot < 1 || !/^[\w-]+$/.test(name) || !path || path.includes("'") ||
    path.split('.').some(p => !p.trim())) return
  return { name: fold(name), path: fold(path) }
}

function append<T>(map: Map<string, T[]>, key: string, value: T) {
  const values = map.get(key)
  if (values) values.push(value)
  else map.set(key, [value])
}

export function referenceIndex<T extends ObjectName>(packages: readonly Package<T>[]) {
  const byName = new Map<string, { file: Package<T>; full: Map<string, T[]>; leaf: Map<string, T[]> }[]>()
  for (const file of packages) {
    const full = new Map<string, T[]>(), leaf = new Map<string, T[]>()
    for (const item of file.textures) {
      const path = fold(item.path)
      append(full, path, item)
      append(leaf, path.slice(path.lastIndexOf('.') + 1), item)
    }
    append(byName, fold(file.name.replace(/\.utx$/i, '')), { file, full, leaf })
  }

  return (value: string): Resolution<T> => {
    const ref = parseReference(value)
    if (!ref) return { status: 'invalid', reason: 'syntax', candidates: [], packages: [] }
    const group = byName.get(ref.name)
    if (!group) return { status: 'missing', reason: 'package-missing', candidates: [], packages: [] }
    const paths = group.map(g => g.file.path)
    const qualified = ref.path.includes('.')
    const candidates = group.flatMap(g => g.full.get(ref.path) ?? (!qualified && g.leaf.get(ref.path) || []))
    const result = { packages: paths, candidates }
    if (group.length > 1) return { ...result, status: 'ambiguous', reason: 'package-ambiguous' }
    const owner = group[0]!
    if (owner.file.issue) return { ...result, status: 'unavailable', reason: 'package-unavailable' }
    if (!candidates.length) return { ...result, status: 'missing', reason: 'object-missing' }
    if (candidates.length > 1) return { ...result, status: 'ambiguous', reason: 'object-ambiguous' }
    const target = candidates[0]!
    if (target.issue) return { ...result, status: 'unavailable', reason: 'object-unavailable' }
    return { ...result, status: owner.full.has(ref.path) ? 'exact' : 'unique', target }
  }
}
