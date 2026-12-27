import type { Catalog, RecordAddress, ResourceFile, Texture, Link, Reason } from '../../src/catalog/index.ts'
import { fold } from '../../src/catalog/links.ts'
import type { Detail, Entry, Query, Scope, Summary } from './protocol.ts'

const problems: Record<Reason, string> = {
  syntax: 'Ожидается имя пакета и путь объекта.',
  'package-missing': 'Пакет не найден среди выбранных UTX.',
  'package-ambiguous': 'Несколько файлов с этим именем пакета.',
  'package-unavailable': 'Пакет найден, но не прочитан.',
  'object-missing': 'В этом пакете нет подходящей текстуры.',
  'object-ambiguous': 'Короткому имени соответствует несколько текстур.',
  'object-unavailable': 'Текстура найдена, но недоступна её палитра.',
}
const number = new Intl.NumberFormat('ru-RU').format
const code = { links: 'l', rows: 'r', files: 'f', textures: 't' } as const
const meta = (t: Texture) => `${t.info.width} × ${t.info.height} · ${t.info.format}`
const display = (value: unknown) => typeof value === 'object' && value !== null
  ? 'text' in value ? String(value.text) : JSON.stringify(value) : String(value)

function rowKey(row: RecordAddress) {
  const values = Object.values(row.key)
  return values.length ? values.map(display).join(' : ') : '#' + (row.index + 1)
}

function position<T>(rows: readonly T[], i: number): T {
  const row = rows[i]
  if (!row) throw new Error('В текущем каталоге нет такого ресурса.')
  return row
}

// IDs are valid only in this worker's immutable snapshot. Never persist an array index as a recipe selector.
export function browse(cat: Catalog) {
  const { rows, files, textures, links } = cat
  const filesById = new Map(files.map((file, i) => [file, 'f' + i]))
  const texturesById = new Map(textures.map((texture, i) => [texture, 't' + i]))
  const outgoing = new Map<ResourceFile, number>()
  const first = new Map<ResourceFile, number>()
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!
    if (row.index === 0) first.set(row.file, i)
  }
  const rowId = (row: RecordAddress) => 'r' + (first.get(row.file)! + row.index)
  let resolved = 0
  for (const link of links) {
    if (link.match.target) resolved++
    const file = link.row.file
    outgoing.set(file, (outgoing.get(file) ?? 0) + 1)
  }
  const dat = files.filter(f => f.family === 'dat').length
  const summary: Summary = {
    files: files.length, dat, utx: files.length - dat, rows: rows.length, textures: textures.length,
    links: links.length, resolved, problems: links.length - resolved, failed: files.filter(f => f.state !== 'ok').length,
  }
  function title(row: RecordAddress) {
    const labels = cat.names(row)
    return row.label || labels.find(r => /-ru\.dat$/i.test(r.file.name))?.label || labels[0]?.label || ''
  }
  function textureEntry(t: Texture): Entry {
    const id = texturesById.get(t)!
    return { id, title: t.path, subtitle: t.file.path, hint: meta(t),
      status: t.issue ? 'partial' : 'ok', ...(!t.issue && { preview: id }) }
  }
  function entry(scope: Scope, i: number): Entry {
    const id = code[scope] + i
    if (scope === 'rows') {
      const row = position(rows, i)
      const references = cat.references(row)
      const label = title(row) || references[0]?.value || row.file.profile!
      return { id, title: label, subtitle: row.file.path, hint: rowKey(row),
        status: references.length ? 'linked' : 'plain' }
    }
    if (scope === 'files') {
      const file = position(files, i)
      return { id, title: file.name, subtitle: file.path, status: file.state,
        hint: file.code ?? (file.family === 'dat' ? file.profile! : number(file.count) + ' текстур') }
    }
    if (scope === 'textures') return textureEntry(position(textures, i))
    const { row, value, field, match } = position(links, i)
    const label = title(row)
    return { id, title: label ? label + ' · ' + value : value, hint: rowKey(row),
      subtitle: row.file.name + ' · ' + field, status: match.status,
      ...(match.target && { preview: texturesById.get(match.target)! }) }
  }

  function detail(id: string): Detail {
    if (!/^[fltr]\d+$/.test(id)) throw new Error('Некорректный адрес ресурса.')
    const scope = id[0] === 'l' ? 'links' : id[0] === 't' ? 'textures' : id[0] === 'r' ? 'rows' : 'files'
    const i = Number(id.slice(1))
    const label = entry(scope, i)
    const fields: [string, string][] = []
    function make(file: ResourceFile, uses: number, targets: Entry[] = []): Detail {
      return { ...label, scope, fields, file: filesById.get(file)!, family: file.family, targets, uses }
    }
    if (scope === 'files') {
      const f = files[i]!
      if (f.issue) fields.push(['Причина', f.issue])
      if (f.container) fields.push(['Контейнер', f.container])
      if (f.profile) fields.push([f.family === 'dat' ? 'Профиль' : 'Версия', f.profile])
      if (f.keys?.length) fields.push(['Ключ', f.keys.join(' + ')])
      if (!f.issue) fields.push([f.family === 'dat' ? 'Записей' : 'Текстур', number(f.count)])
      fields.push(['Размер', number(f.size) + ' Б'])
      if (f.sha256) fields.push(['SHA-256', f.sha256])
      return { ...make(f, f.family === 'dat' ? outgoing.get(f) ?? 0 : f.count),
        ...(f.family === 'dat' && { records: f.count }) }
    }
    if (scope === 'rows') {
      const row = rows[i]!
      fields.push(['Профиль', row.file.profile!], ['Строка', number(row.index + 1)])
      for (const [k,v] of Object.entries(row.key)) fields.push([k, display(v)])
      const refs = cat.references(row)
      const peers = cat.peers(row).map(other => entry('rows', first.get(other.file)! + other.index))
      return { ...make(row.file, refs.length), peers }
    }
    if (scope === 'textures') {
      const t = textures[i]!
      fields.push(['Формат', meta(t)], ['Уровней MIP', String(t.info.levels.length)])
      if (t.dependency) fields.push(['Внешняя палитра', t.dependency])
      if (t.issue) fields.push(['Причина', t.issue])
      const uses = cat.uses(t)
      fields.push(['Записей DAT', number(new Set(uses.map(l => l.row)).size)])
      return { ...make(t.file, uses.length), possible: cat.possibleUses(t).length }
    }
    const { row, value, field, match } = links[i]!
    if (match.reason) fields.push(['Причина', problems[match.reason]])
    fields.push(['Файл', row.file.path], ['Поле', field], ['Значение', value])
    for (const [k,v] of Object.entries(row.key)) fields.push([k, display(v)])
    if (!Object.keys(row.key).length) fields.push(['Строка', String(row.index + 1)])
    for (const name of cat.names(row)) fields.push([name.file.name, name.label])
    if (match.reason && match.packages.length) fields.push(['Пакеты', match.packages.join(', ')])
    if (match.target) fields.push(['Ссылок на текстуру', number(cat.uses(match.target).length)])
    return { ...make(row.file, 0, match.candidates.map(textureEntry)), record: rowId(row) }
  }

  function lookup(row: RecordAddress, link?: Link) {
    const parts = [row.file.path, row.file.profile, row.label, rowKey(row)]
    for (const name of cat.names(row)) if (name !== row) parts.push(name.label)
    if (link) {
      parts.push(link.field, link.value)
      for (const c of link.match.candidates) parts.push(c.file.path, c.path)
    } else for (const ref of cat.references(row)) parts.push(ref.field, ref.value)
    return fold(parts.join('\n'))
  }
  const text: Record<Scope, string[]> = { files: [], textures: [], links: [], rows: [] }
  function searchText(scope: Scope, i: number) {
    const cache = text[scope]
    if (cache[i] !== undefined) return cache[i]
    if (scope === 'links') return cache[i] = lookup(links[i]!.row, links[i])
    if (scope === 'rows') return cache[i] = lookup(rows[i]!)
    const t = scope === 'textures' ? textures[i] : undefined
    const file = t?.file ?? files[i]!
    return cache[i] = fold([file.path, file.profile, file.container, file.code, t?.path, t?.info.format].join('\n'))
  }

  function select({ scope, term, status, related }: Query) {
    const result: number[] = []
    const parts: string[] = []
    const keys: [string,number][] = []
    for (const part of fold(term.trim()).split(/\s+/)) {
      if (!part) continue
      const selector = (scope === 'links' || scope === 'rows') && /^(\w+):(-?\d+)$/.exec(part)
      if (selector) keys.push([selector[1]!, Number(selector[2])])
      else parts.push(part)
    }
    const possible = related?.startsWith('possible:')
    const owner = possible ? related!.slice('possible:'.length) : related
    for (let i = 0; i < summary[scope]; i++) {
      if (scope === 'links') {
        const { row, match } = links[i]!
        if (status && status !== match.status) continue
        if (owner) {
          if (owner.startsWith('f')) { if (filesById.get(row.file) !== owner) continue }
          else if (owner.startsWith('r')) { if (rowId(row) !== owner) continue }
          else if (possible) {
            if (match.target || !match.candidates.some(t => texturesById.get(t) === owner)) continue
          } else if (!match.target || texturesById.get(match.target) !== owner) continue
        }
      } else if (scope === 'rows') {
        const row = rows[i]!
        if (owner && filesById.get(row.file) !== owner) continue
        if (status && status !== (cat.references(row).length ? 'linked' : 'plain')) continue
      } else if (scope === 'files') {
        const f = files[i]!
        if (status === 'issues' ? f.state === 'ok' : status && f.state !== status) continue
      } else {
        const t = textures[i]!
        if (owner && filesById.get(t.file) !== owner) continue
        if (status && status !== (t.issue ? 'partial' : 'ok')) continue
      }
      if (keys.length) {
        const row = scope === 'links' ? links[i]!.row : rows[i]!
        if (!keys.every(([key, value]) => {
          const field = row.file.profile === 'skillgrp' && (key === 'id' || key === 'level') ? 'skill_' + key : key
          return row.key[field] === value
        })) continue
      }
      if (parts.length) {
        const value = searchText(scope, i)
        if (!parts.every(p => value.includes(p))) continue
      }
      result.push(i)
    }
    return result
  }

  let previous = '', hits: number[] = []
  function query(input: Query, offset: number, limit: number) {
    const key = JSON.stringify([input.scope, input.status, input.term, input.related])
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 512) {
      throw new Error('Некорректные границы выдачи.')
    }
    if (key !== previous) {
      hits = select(input)
      previous = key
    }
    return { total: hits.length, offset, items: hits.slice(offset, offset + limit).map(i => entry(input.scope, i)) }
  }
  function texture(id: string) {
    if (!/^t\d+$/.test(id)) throw new Error('Неверный адрес текстуры.')
    return position(textures, Number(id.slice(1)))
  }
  async function cells(id: string): Promise<[string, string][]> {
    if (!/^r\d+$/.test(id)) throw new Error('Неверный адрес записи.')
    const record = await cat.cells(position(rows, Number(id.slice(1))))
    return Object.entries(record).map(([field, value]) => [field, display(value)])
  }
  return { summary, detail, query, texture, cells }
}
