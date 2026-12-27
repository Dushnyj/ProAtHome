import { createWorkspace as tables, isSdkError } from 'datelier/sdk'
import { openUtx, UtxError, type TextureInfo } from 'utx-engine'
import { createWorkspace as packages, type Original } from 'utx-engine/sdk'
import { packagePath } from 'utx-engine/transfer'
import { extractDat } from './dat.ts'
import { fold, referenceIndex, type Resolution } from './links.ts'
import type { Catalog, ResourceFile, Texture, RecordAddress, Link } from './model.ts'
import { prepare, readSnapshot, type BuildOptions, type Source } from './source.ts'
import { recordIndex } from './records.ts'

export type { Catalog, ResourceFile, Texture, RecordAddress, Link } from './model.ts'
export type { BuildOptions, Source } from './source.ts'
export type { Resolution, Reason } from './links.ts'

interface Package {
  file: ResourceFile
  infos: readonly TextureInfo[]
  palettes: readonly string[]
}

function bindTextures(inputs: Package[]) {
  const owners = new Map<string, Package[]>()
  for (const item of inputs) {
    const key = fold(item.file.name)
    const group = owners.get(key) ?? []
    group.push(item)
    owners.set(key, group)
  }
  const textures: Texture[] = []
  const index = inputs.map(({ file, infos }) => {
    const items = infos.map((info): Texture => {
      const row = { file, info, path: info.path }
      if (!info.palette || !('external' in info.palette)) return row
      const { packageName, path } = info.palette.external
      const name = packageName + '.utx'
      const group = owners.get(fold(name)) ?? []
      if (group.length !== 1) {
        const problem = group.length ? 'Несколько пакетов палитры' : 'Нет пакета палитры'
        return { ...row, dependency: name, issue: problem + ': ' + name }
      }
      const owner = group[0]!
      const external = { ...row, dependency: owner.file.path }
      if (owner.file.issue || owner.palettes.filter(p => fold(p) === fold(path)).length !== 1) {
        return { ...external, issue: 'Недоступна палитра ' + packageName + '.' + path }
      }
      return external
    })
    if (items.some(t => !!t.issue)) {
      // Only affected textures are unavailable; callers can still use the others.
      Object.assign(file, { state: 'partial' })
    }
    for (const t of items) textures.push(t)
    return { name: file.name, path: file.path, textures: items, issue: file.issue }
  })
  return { textures, resolve: referenceIndex(index) }
}

function failure(error: unknown): Pick<ResourceFile, 'state' | 'code' | 'issue'> {
  if (error instanceof UtxError) {
    return { state: ['container','profile'].includes(error.code) ? 'unsupported' : 'error',
      code: error.code, issue: error.message }
  }
  if (isSdkError(error)) {
    const { code, message } = error.diagnostic
    return { state: /UNSUPPORTED|CONTAINER|UNKNOWN_PROFILE/.test(code) ? 'unsupported' : 'error', code, issue: message }
  }
  return { state: 'error', code: 'read', issue: error instanceof Error ? error.message : String(error) }
}

function reverse<K>(map: Map<K, Link[]>, key: K, link: Link) {
  const group = map.get(key)
  if (group) group.push(link)
  else map.set(key, [link])
}

function connect(edges: Omit<Link, 'match'>[], resolve: Catalog['resolve']) {
  const reverseIndex = new Map<Texture, Link[]>(), possible = new Map<Texture, Link[]>()
  const byRow = new Map<RecordAddress, Link[]>()
  const cache = new Map<string, Resolution<Texture>>()
  const links: Link[] = []
  for (const edge of edges) {
    let match = cache.get(edge.value)
    if (!match) {
      match = resolve(edge.value)
      cache.set(edge.value, match)
    }
    const link = { ...edge, match }
    links.push(link)
    reverse(byRow, link.row, link)
    if (match.target) reverse(reverseIndex, match.target, link)
    else for (const candidate of match.candidates) reverse(possible, candidate, link)
  }
  return {
    links, resolve,
    uses: (texture: Texture) => reverseIndex.get(texture) ?? [],
    possibleUses: (texture: Texture) => possible.get(texture) ?? [],
    references: (row: RecordAddress) => byRow.get(row) ?? [],
  }
}

const protectedHeader = new TextEncoder().encode('ActiveAnticheatCrypt')

/** Index the selected files only. No path is ever opened on behalf of an object reference.
 * At most one input is decoded at a time; the retained data is metadata, not client bytes. */
export async function buildCatalog(sources: readonly Source[], options: BuildOptions = {}): Promise<Catalog> {
  const inputs = prepare(sources)
  const check = () => options.signal?.throwIfAborted()
  const files: ResourceFile[] = [], rows: RecordAddress[] = [], raw: Omit<Link,'match'>[] = []
  const utx: Package[] = [], originals: Original[] = []
  if (!globalThis.crypto?.subtle) throw new Error('Для проверки файлов нужен защищённый контекст Web Crypto.')
  for (const input of inputs) {
    check()
    const { path, size } = input
    options.progress?.(files.length, inputs.length, path)
    check()
    const name = path.split('/').at(-1)!
    const family = /\.dat$/i.test(name) ? 'dat' : 'utx'
    const base: ResourceFile = { name, family, path, size, state: 'ok', count: 0 }
    const before = rows.length, refs = raw.length
    let digest: string | undefined
    try {
      const { bytes, sha256 } = await readSnapshot(input)
      check()
      digest = sha256
      if (protectedHeader.every((value, i) => bytes[i] === value)) {
        const file: ResourceFile = { ...base, sha256, state: 'unsupported', code: 'ActiveAnticheatCrypt',
          issue: 'Контейнер ActiveAnticheatCrypt не поддерживается.' }
        files.push(file)
        if (family === 'utx') utx.push({ file, infos: [], palettes: [] })
      } else if (family === 'dat') {
        const doc = await tables([{ path, bytes }]).open(path)
        check()
        if (doc.sha256 !== sha256) throw new Error('Изменились байты таблицы.')
        const file = { ...base, sha256, container: doc.container, profile: doc.profile,
          keys: doc.schema.keyFields, count: doc.rowCount }
        extractDat(doc, ({ index, key, label, refs }) => {
          const row = { file, index, key, label }
          rows.push(row)
          for (const ref of refs) raw.push({ row, field: ref.field, value: ref.value })
        }, check)
        if (rows.length - before !== file.count) throw new Error('Число записей не совпало со схемой DAT.')
        files.push(file)
      } else {
        packagePath(path)
        const pkg = openUtx(name, bytes)
        const file = { ...base, sha256, container: pkg.container, profile: pkg.version + '/' + pkg.licensee,
          count: pkg.textures.length }
        utx.push({ file, infos: pkg.textures, palettes: pkg.palettes.map(p => p.path) })
        originals.push({ path, sha256, read: input.read })
        files.push(file)
      }
    } catch (error) {
      check()
      // Roll back a partially traversed DAT. Other files are independent.
      rows.length = before
      raw.length = refs
      const file = { ...base, ...(digest && { sha256: digest }), ...failure(error) }
      files.push(file)
      if (family === 'utx') utx.push({ file, infos: [], palettes: [] })
    }
  }
  options.progress?.(files.length, inputs.length, '')
  check()
  const { textures, resolve } = bindTextures(utx)
  const graph = connect(raw, resolve)
  const records = recordIndex(files, rows)
  const registered = new Set(textures)
  const tableSources = new Map<ResourceFile, { first: number; read: Source['read'] }>()
  let first = 0
  for (const [i, file] of files.entries()) {
    if (file.family !== 'dat' || file.state !== 'ok') continue
    tableSources.set(file, { first, read: inputs[i]!.read })
    first += file.count
  }
  const reader = packages(originals)
  return Object.freeze({
    files, rows, textures, ...graph, ...records,
    async cells(row: RecordAddress) {
      const source = tableSources.get(row.file)
      if (!source || rows[source.first + row.index] !== row) throw new Error('Запись из другого каталога.')
      const { path, sha256, size } = row.file
      const bytes = await source.read()
      if (bytes.length !== size) throw new Error('Изменился размер DAT. Повторите индексацию.')
      const doc = await tables([{ path, bytes }]).open(path)
      if (doc.sha256 !== sha256) throw new Error('Изменился DAT. Повторите индексацию.')
      const result = doc.select({}, { offset: row.index, limit: 1 })[0]
      if (!result) throw new Error('Нет записи с таким индексом.')
      return result
    },
    async pixels(texture: Texture, level = 0) {
      if (!registered.has(texture)) throw new Error('Текстура из другого каталога.')
      if (texture.issue) throw new Error(texture.issue)
      // Deferred SDK reader rechecks the digest for this package and any external palette.
      const pkg = await reader.open(texture.file.path)
      return pkg.pixels(texture.path, level)
    },
  })
}
