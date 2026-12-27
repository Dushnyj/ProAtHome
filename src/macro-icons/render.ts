import { unzlibSync } from 'fflate'
import { decode, encodePixels } from 'utx-engine/native'
import { originalHash } from '../bars/vitality-render.ts'
import { failure } from '../messages.ts'
import { macroBytes, macroCount, macroSize } from './profile.ts'
import stock from './stock.json' with { type: 'json' }
import armor from '../../assets/macros/armor.json' with { type: 'json' }
import professions from '../../assets/macros/professions.json' with { type: 'json' }

const reference = unzlibSync(Uint8Array.from(atob(stock.dxt1), c => c.charCodeAt(0)))
if (stock.source !== originalHash || reference.length !== macroCount * macroBytes)
  throw failure('Повреждён эталон иконок макросов.', 'Invalid macro icon reference.')

function original(slot: number) {
  if (!Number.isInteger(slot) || slot < 1 || slot > macroCount)
    throw failure('Нет такого слота макроса.', 'Invalid macro slot.')
  return reference.subarray((slot - 1) * macroBytes, slot * macroBytes)
}

export const decodeMacro = (bytes: Uint8Array) => decode('DXT1', macroSize, macroSize, bytes).rgba
export const macroStock: readonly Uint8Array[] = Object.freeze(
  Array.from({ length: macroCount }, (_, i) => decodeMacro(original(i + 1))))

// A gallery icon can be moved to another slot. A second BC1 fit would degrade
// the reference artwork even when the user made no graphic edits. Key two
// interior pixels once, then verify every byte of the shortlisted contenders.
const signature = (a: Uint8Array) => {
  const view = new DataView(a.buffer, a.byteOffset, a.byteLength)
  return view.getUint32(4 * (10 * macroSize + 12)) ^ view.getUint32(4 * (20 * macroSize + 19))
}
const donors = new Map<number, {pixels:Uint8Array, native:Uint8Array}[]>()
function register(pixels:Uint8Array,native:Uint8Array) {
  const key = signature(pixels)
  const candidates = donors.get(key) ?? []
  candidates.push({pixels,native})
  donors.set(key, candidates)
}
for (const [i,pixels] of macroStock.entries()) register(pixels,original(i+1))

function gallery(blocks: Record<string,string>): ReadonlyMap<string,Uint8Array> {
  return new Map(Object.entries(blocks).map(([path,data]) => {
    const native = Uint8Array.from(atob(data), c => c.charCodeAt(0))
    if (native.length !== macroBytes) throw failure('Повреждена иконка макроса.', 'Invalid macro icon.')
    const pixels = decodeMacro(native)
    register(pixels,native)
    return [path,pixels]
  }))
}

export const armorIcons = gallery(armor)
const classArt = gallery(professions.blocks)
export const professionIcons: ReadonlyMap<string,Uint8Array> = new Map(
  Object.entries(professions.classes).map(([key,path]) => {
    const rgba = classArt.get(path)
    if (!rgba) throw failure('Нет иконки профессии.', 'Missing class icon.')
    return [key,rgba]
  }))

function compress(rgba: Uint8Array) {
  if (!(rgba instanceof Uint8Array) || rgba.length !== macroSize * macroSize * 4)
    throw failure('Нужна иконка RGBA 32×32.', 'Expected a 32×32 RGBA icon.')
  for (const {pixels,native} of donors.get(signature(rgba)) ?? []) {
    if (pixels.every((value, j) => value === rgba[j])) return native.slice()
  }
  // Whole-image replacement: previous mods never donate BC1 blocks. Coverage
  // is one bit (alpha <128 becomes transparent).
  return encodePixels('DXT1', { width: macroSize, height: macroSize, rgba })
}

export function macroPreview(rgba: Uint8Array): Uint8Array {
  return decodeMacro(compress(rgba))
}

// A null image is an explicit reset, not lossless-looking RGBA re-encoded as
// BC1. Keep the reference bytes private and return an independent copy.
export function macroNative(slot: number, image: string | null) {
  const native = original(slot)
  return image === null ? native.slice() : compress(Uint8Array.from(atob(image), ch => ch.charCodeAt(0)))
}
