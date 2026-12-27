import type { Cells, Document, Field, Value } from 'datelier/sdk'

export interface DatRow {
  index: number
  key: Cells
  label: string
  refs: { field: string; value: string }[]
}

// A "." does not imply a texture: Unreal uses the same syntax for meshes, sounds and effects.
// Keep this allowlist by profile, not by filename, translated caption or installed UTX names.
const itemFields = ['drop_tex1', 'drop_tex2', 'drop_tex3', 'drop_extratex1', 'icon']
const slots = new Map<string, readonly string[]>([
  ['skillgrp', ['icon', 'icon_panel']],
  ['etcitemgrp', [...itemFields, 'fort', 'mesh_tex_pair_tex']],
  ['armorgrp', itemFields],
  ['weapongrp', [...itemFields, 'wpn_tex', 'icons']],
  ['npcgrp', ['tex1', 'tex2', 'icon']],
  ['chargrp', ['hair_tab', 'p2']],
  ['vehiclepartsgrp', ['mshtex_tex']],
  ['mantleexception', ['entries']],
  ['actionname', ['icon']],
  ['productname', ['icon']],
  ['hennagrp', ['icon']],
  ['goodsicon', ['icon']],
  ['symbolname', ['alias']],
  ['castlename', ['extra1', 'extra2', 'extra3']],
  ['zonename', ['map']],
  ['creditgrp', ['image']],
])

function textureField(profile: string, key: string) {
  if (profile === 'chargrp' && /^(face|glove|upper|lower|boot)_tex(_add)?$/.test(key)) return true
  if (profile === 'armorgrp' && key.endsWith('_texture')) return true
  return slots.get(profile)?.includes(key)
}

function text(value: Value | undefined): string {
  if (typeof value === 'string') return value
  return value && typeof value === 'object' && 'text' in value ? value.text : ''
}

function add(refs: DatRow['refs'], field: string, value: Value | undefined) {
  const raw = text(value)
  const token = raw.trim()
  if (token && !/^none$/i.test(token)) refs.push({ field, value: raw })
}

type Reader = (refs: DatRow['refs'], value: Value | undefined) => void

function reader(profile: string, { key, kind, items }: Field): Reader {
  if (kind === 'tupleList') {
    // DATelier represents tuples as arrays in schema order, not JS objects.
    const position = items?.findIndex(f => f.key === 'resource')
    if (position === undefined || position < 0) throw new Error(`${profile}.${key}: отсутствует поле resource.`)
    return (refs, values) => {
      if (!Array.isArray(values)) return
      values.forEach((tuple, i) => {
        if (Array.isArray(tuple)) add(refs, `${key}[${i}].resource`, tuple[position])
      })
    }
  }
  if (kind === 'unicodeList') {
    // Fixed alternating hair pairs [mesh, texture]. Empty slots retain their physical positions.
    const paired = profile === 'chargrp' && key === 'hair_tab'
    return (refs, values) => {
      if (!Array.isArray(values)) return
      for (let i = paired ? 1 : 0; i < values.length; i += paired ? 2 : 1) add(refs, `${key}[${i}]`, values[i])
    }
  }
  if (kind === 'unicode' || kind === 'ascf') return (refs, value) => add(refs, key, value)
  throw new Error(`${profile}.${key}: неизвестный тип поля текстуры ${kind}.`)
}

// Never turn arbitrary descriptions into labels or derive a name by guessing a resource's suffix.
function label(profile: string, row: Cells) {
  switch (profile) {
    case 'actionname': return text(row.cmd) || text(row.name)
    case 'castlename': return text(row.castle_name)
    case 'servername': return text(row.server_name)
    case 'symbolname': return text(row.filename)
    case 'zonename': return text(row.zone_name)
    case 'questname': return text(row.main_name)
    case 'npcname': case 'itemname': case 'skillname': case 'productname': case 'hennagrp':
    case 'staticobject': case 'huntingzone': case 'commandname': case 'recipe-c': case 'chargrp':
    case 'exceptionminimapdata': case 'posteffectdata':
      return text(row.name)
    default: return ''
  }
}

/** Emit every physical record. SDK select() returns detached cells; repeated offset queries would rescan the table. */
export function extractDat(doc: Document, emit: (row: DatRow) => void, check?: () => void): void {
  check?.()
  const { profile, schema } = doc
  const columns = schema.fields.filter(f => textureField(profile, f.key))
    .map(f => ({ key: f.key, read: reader(profile, f) }))
  const rows = doc.select()
  if (rows.length !== doc.rowCount) throw new Error(`${doc.path}: получены не все строки DAT.`)
  for (const [index, row] of rows.entries()) {
    if (index % 256 === 0) check?.()
    const key: Cells = {}
    for (const k of schema.keyFields) {
      const value = row[k]
      if (value !== undefined) key[k] = value
    }
    const refs: DatRow['refs'] = []
    for (const column of columns) column.read(refs, row[column.key])
    // Display labels are not selectors. Strip trailing NUL padding and whitespace there only.
    emit({ index, key, label: label(profile, row).replace(/\0+$/, '').trim(), refs })
  }
}
