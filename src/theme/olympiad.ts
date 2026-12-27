import type { MipLevel, TextureInfo } from 'utx-engine'
import { Reader, type ByteSource, FILE_FOOTER_BYTES, FILE_PREFIX_BYTES, decode, byteLength } from 'utx-engine/native'
import { failure } from '../messages.ts'
import { extraProfiles } from './extra-profile.ts'
import { encodeLevels, forFile } from './index.ts'
import { native } from './materials.ts'
import type { SharedEdit } from './package.ts'
import { parseTheme, standardTheme } from './settings.ts'

const profile = extraProfiles.olympiad
const invalid = () => failure('Неизвестная структура ui.ugx. Файл не изменён.', 'Unsupported ui.ugx layout. The file was not changed.')
function requireField(value: unknown): asserts value {
  if (!value) throw invalid()
}

// The SDK exposes texture packages only. This is the same GamekitData121
// representation, limited to the exact original UGX basename. It has no
// Engine.Texture objects: two of the ten Engine.GFxFlash exports contain DDS.
const signature = Uint8Array.from([...'GamekitData121'].flatMap(c => [c.charCodeAt(0), 0]))
const code = [...profile.filename.toLowerCase()].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) & 255
function transfer(source: Uint8Array, target: Uint8Array) {
  requireField(source.length === target.length)
  for (let i = 0; i < source.length; i++) target[i] = source[i]! ^ code
}

const atlas = new Map([
  ['olympiadArenaListWnd_I9', { prefix: 5, width: 1024, height: 512, count: 11 }],
  ['olympiadResultWnd_I7', { prefix: 6, width: 2048, height: 512, count: 12 }],
])

function readAtlas(body: ByteSource, path: string, start: number, end: number): TextureInfo {
  const shape = atlas.get(path)
  requireField(shape)
  const object = new Reader(body, start, end)
  // None, dds and the length of the embedded file, all compact indices.
  requireField(object.index() === 0 && object.index() === 2 && object.index() === object.remaining)
  const header = object.position
  requireField(header - start === shape.prefix && object.u32() === 0x20534444 && object.u32() === 124)
  const { width, height, count } = shape
  object.skip(4)
  requireField(object.u32() === height && object.u32() === width && object.u32() === width * height)
  object.skip(4)
  requireField(object.u32() === count)
  object.skip(76 - (object.position - header))
  requireField(object.u32() === 32 && object.u32() === 4 && object.u32() === 0x33545844)
  object.skip(128 - (object.position - header))
  const levels: MipLevel[] = []
  for (let i = 0; i < count; i++) {
    const w = Math.max(1, width >> i), h = Math.max(1, height >> i)
    const length = byteLength('DXT3', w, h)
    levels.push(Object.freeze({ width: w, height: h, offset: object.skip(length) + FILE_PREFIX_BYTES, length }))
  }
  requireField(!object.remaining)
  return Object.freeze({ path, width, height, editable: true, format: 'DXT3', levels: Object.freeze(levels), emptyTailLevels: 0 })
}

function directory(bytes: Uint8Array) {
  requireField(profile.filename === 'ui.ugx' && bytes.length === profile.fileSize &&
    signature.length === FILE_PREFIX_BYTES && signature.every((v, i) => bytes[i] === v))
  const body = {
    length: bytes.length - FILE_PREFIX_BYTES - FILE_FOOTER_BYTES,
    byte: (i: number) => bytes[FILE_PREFIX_BYTES + i]! ^ code,
  }
  const header = new Reader(body)
  requireField(header.u32() === 0x9e2a83c1 && header.u16() === 123 && header.u16() === 37 && header.u32() === 1)
  const nameCount = header.u32(), nameOffset = header.u32()
  const exportCount = header.u32(), exportOffset = header.u32()
  const importCount = header.u32(), importOffset = header.u32()
  requireField(nameCount === 19 && importCount === 2 && exportCount === 10)
  header.skip(16)
  requireField(header.u32() === 1 && header.u32() === exportCount && header.u32() === nameCount &&
    header.position === nameOffset && nameOffset < importOffset && importOffset < exportOffset)
  const names = new Reader(body, nameOffset, importOffset)
  const table = Array.from({ length: nameCount }, () => {
    const name = names.string(256)
    names.skip(4)
    return name
  })
  requireField(table[0] === 'None' && table[2] === 'dds' && new Set(table).size === table.length)
  const imports = new Reader(body, importOffset, exportOffset)
  for (const [type, outer, name] of [['Class', -2, 'GFxFlash'], ['Package', 0, 'Engine']] as const) {
    requireField(table[imports.index()] === 'Core' && table[imports.index()] === type &&
      imports.i32() === outer && table[imports.index()] === name)
  }
  requireField(!imports.remaining)
  const exports = new Reader(body, exportOffset)
  const textures = new Map<string, TextureInfo>()
  let previous = names.position
  for (let i = 0; i < exportCount; i++) {
    requireField(exports.index() === -1 && exports.index() === 0 && exports.i32() === 0)
    const path = table[exports.index()]
    requireField(path && exports.u32() === 0xf0004)
    const size = exports.index(), start = exports.index()
    requireField(start === previous && size > 0 && start + size <= importOffset)
    previous = start + size
    if (!atlas.has(path)) continue
    requireField(!textures.has(path))
    textures.set(path, readAtlas(body, path, start, previous))
  }
  requireField(previous === importOffset && exports.string(12) === 'SafePackage' &&
    !exports.remaining && textures.size === atlas.size)
  return textures
}

/** No Flash, IME or font data crosses the worker boundary. The canonical
 * package digest also covers both DDS headers, all tables and the trailer. */
export async function openOlympiad(input: Uint8Array) {
  requireField(input instanceof Uint8Array && input.length === profile.fileSize)
  const clean = new Uint8Array(input)
  let tables: ReturnType<typeof directory>
  try { tables = directory(clean) } catch { throw invalid() }
  function texture(path: string) {
    const entry = tables.get(path)
    requireField(entry)
    return entry
  }
  const mips = new Map<string, Uint8Array[]>()
  function pixels(path: string, index = 0) {
    const level = texture(path).levels[index]
    const raw = mips.get(path)?.[index]
    requireField(level && raw)
    return decode('DXT3', level.width, level.height, raw)
  }
  const skin = new Map<string, Uint8Array>()
  const rows = forFile('olympiad')
  requireField(rows.length === atlas.size)
  for (const m of rows) {
    const t = texture(m.path)
    requireField(m.format === 'DXT3' && m.width === t.width && m.height === t.height &&
      m.group === 'olympiad' && !mips.has(m.path) && t.levels.length === 1 + (m.mips?.length ?? 0))
    let changed = false
    const levels = t.levels.map(({ offset, length }, i) => {
      const current = new Uint8Array(length)
      const plane = clean.subarray(offset, offset + length)
      transfer(plane, current)
      const original = native(m, i)
      if (!changed && current.some((octet, j) => octet !== original[j])) changed = true
      transfer(original, plane)
      return current
    })
    mips.set(m.path, levels)
    if (changed) skin.set(m.path, pixels(m.path).rgba)
  }
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', clean))
  requireField(Array.from(sum, x => x.toString(16).padStart(2, '0')).join('') === profile.originalHash.toLowerCase())

  function build(edit: SharedEdit) {
    requireField(!edit.gauges && !edit.targets && !edit.highlights && !edit.macros)
    const theme = edit.theme && parseTheme(edit.theme)
    const active = theme?.groups.olympiad
    const result = clean.slice()
    if (active && standardTheme(theme)) return result
    for (const m of rows) {
      const chain = active ? encodeLevels(m, theme) : mips.get(m.path)!
      const levels = texture(m.path).levels
      requireField(chain.length === levels.length)
      for (const [i, level] of levels.entries()) {
        transfer(chain[i]!, result.subarray(level.offset, level.offset + level.length))
      }
    }
    return result
  }
  const pkg = { textures: [...tables.values()], texture, pixels }
  return { targets: undefined, standard: skin.size === 0, mips, skin, fill: undefined, pkg, build }
}
