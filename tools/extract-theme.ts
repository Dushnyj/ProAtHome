// Run from the repository root with the offline stock export. No client access.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, sep } from 'node:path'
import { zlibSync } from 'fflate'
import { decode, byteLength } from 'utx-engine/native'
import { originalHash as bars } from '../src/bars/profile.ts'
import { originalHash as vitality } from '../src/bars/vitality-render.ts'
import { extraProfiles } from '../src/theme/extra-profile.ts'
import { describe, requiredMaterials } from '../src/theme/catalog.ts'
import { filename as targetsFile, originalHash as targets } from '../src/targets/profile.ts'
import { filename as chatFile, originalHash as chat } from '../src/theme/chat-profile.ts'

type Texture = {
  package: string; path: string; format: string; width: number; height: number; mips: number
  split9: string; dds: string; ddsSHA256: string; rgbaSHA256: string
}

const root = resolve('exports/window-themes/stock')
const { sources, entries }: { sources: Record<string, string>; entries: Texture[] } =
  JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'))
const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
const files = [
  ['L2UI_CT1.utx', 'bars', bars], ['patch.utx', 'vitality', vitality], [chatFile, 'chat', chat],
  [targetsFile, 'targets', targets],
  [extraProfiles.community.filename, 'community', extraProfiles.community.originalHash],
  [extraProfiles.tabs.filename, 'tabs', extraProfiles.tabs.originalHash],
  [extraProfiles.olympiad.filename, 'olympiad', extraProfiles.olympiad.originalHash],
] as const
// Verified DXT chains: GroupBox, CT1 frame buttons and refinery slots.
// Never opt in other multi-level atlases by prefix alone.
const backgrounds = new Set(['GroupBox.GroupBox_DF', 'GroupBox.GroupBox_DF_Text', 'GroupBox.GroupBox_DF_2nd'])
const layers = []
const chunks: Uint8Array[] = []
let offset = 0
for (const [name, file, hash] of files) {
  if (sources[name]?.toLowerCase() !== hash.toLowerCase()) throw Error('Unexpected base: ' + name)
  const paths = new Set<string>()
  for (const asset of entries) {
    const { path, format, width, height, mips, split9 } = asset
    if (asset.package !== name) continue
    const definition = describe(file, path)
    if (!definition) continue
    const { group, finish, levels } = definition
    if (file === 'bars' && backgrounds.has(path)) {
      if (mips !== 4 || width !== 8 || height !== 8 || !['DXT3', 'DXT5'].includes(format)) {
        throw Error('Unexpected GroupBox layout: ' + path)
      }
    } else if (mips !== levels) {
      if (finish) throw Error('Unexpected mip count: ' + path)
      continue
    }
    if (levels === 5 && (width !== 16 || height !== 16 || format !== 'DXT3'))
      throw Error('Unexpected small frame control: ' + path)
    if (levels === 7 && (width !== 64 || height !== 64 || (format !== 'DXT3' && format !== 'DXT5')))
      throw Error('Unexpected refinery slot: ' + path)
    if (file === 'olympiad' && (width !== (levels === 11 ? 1024 : 2048) || height !== 512 || format !== 'DXT3'))
      throw Error('Unexpected Olympiad DDS: ' + path)
    const source = resolve(root, asset.dds)
    if (!source.startsWith(root + sep) || paths.has(path.toLowerCase())) throw Error('Invalid asset: ' + path)
    paths.add(path.toLowerCase())
    const dds = readFileSync(source)
    const raw = dds.subarray(128)
    const split = split9 ? split9.split(',').map(Number) : []
    const opaqueHeader = file === 'vitality' && path === 'WorldExchangeWnd.WE_TopImg'
    if ((format !== 'RGBA8' && format !== 'DXT3' && format !== 'DXT5' && format !== 'DXT1') ||
        (format === 'DXT1') !== opaqueHeader ||
        dds.toString('ascii', 0, 4) !== 'DDS ' || dds.readUInt32LE(12) !== height ||
        dds.readUInt32LE(16) !== width || dds.readUInt32LE(28) !== mips || digest(dds) !== asset.ddsSHA256 ||
        (split.length && (split.length !== 6 || split.some((n, i) => !Number.isInteger(n) || n < 0 ||
          n > (i < 3 ? width : height) || (i % 3 && n < split[i - 1]!))))) throw Error('Bad stock asset: ' + path)
    const length = byteLength(format, width, height)
    const tail = []
    let total = length
    for (let i = 1; i < mips; i++) {
      const size = byteLength(format, Math.max(1, width >> i), Math.max(1, height >> i))
      tail.push({ offset: offset + total, length: size })
      total += size
    }
    if (raw.length !== total || digest(decode(format, width, height, raw.subarray(0, length)).rgba) !== asset.rgbaSHA256) {
      throw Error('Bad mip payload: ' + path)
    }
    layers.push({ file, path, width, height, format, group, finish, split, offset, length, ...(tail.length && { mips: tail }) })
    chunks.push(raw)
    offset += raw.length
  }
  if (file === 'bars') for (const path of backgrounds) {
    if (!paths.has(path.toLowerCase())) throw Error('Missing GroupBox: ' + path)
  }
  const missing = [...requiredMaterials.keys()].filter(k => k.startsWith(file + ':') && !paths.has(k.split(':')[1]!))
  if (missing.length) throw Error('Incomplete theme families: ' + missing.join(', '))
  console.log(name, paths.size)
}
const bytes = Buffer.concat(chunks)
const data = Buffer.from(zlibSync(bytes, { level: 9 })).toString('base64')
const json = JSON.stringify({ layers, data })
console.log(layers.length, 'materials,', bytes.length, 'bytes;', json.length, 'embedded bytes')
writeFileSync('src/theme/stock.json', json + '\n')
