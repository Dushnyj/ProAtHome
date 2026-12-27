import { unzlibSync } from 'fflate'
import { openUtx } from 'utx-engine'
import { decode, encodeChanges, readLevel, writeLevel } from 'utx-engine/native'
import reference from '../../assets/marker/standard.json' with { type: 'json' }
import { failure } from '../messages.ts'
import { fileSize, filename, levelSize, manifest, markerSide, pixelBytes } from './profile.ts'
import { markerParts, parseMarker, standardMarker, type MarkerPart, type MarkerSettings } from './settings.ts'
import { paintMarker } from './render.ts'

export { filename, fileSize, originalHash } from './profile.ts'
export { markerDefaults, parseMarker, type MarkerSettings } from './settings.ts'

const invalid = () => failure('Не удалось проверить уровни метки перемещения.', 'Could not verify the movement marker mip levels.')
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i])
let original: Uint8Array | undefined
function stock() {
  if (!original) {
    original = unzlibSync(Uint8Array.from(atob(reference.pixels), c => c.charCodeAt(0)))
    if (original.length !== reference.size) throw invalid()
  }
  return original
}

let cursor = 0
const profile = markerParts.map(part => {
  const size = markerSide(part), levels = []
  for (let side = size; side >= 1; side >>= 1) {
    const length = levelSize(side)
    levels.push({ side, offset: cursor, length })
    cursor += length
  }
  return { part, size, levels }
})
if (cursor !== reference.size) throw invalid()

function unpack(native: Uint8Array) {
  const result = new Uint8Array(pixelBytes)
  let start = 0
  for (const { levels, size } of profile) {
    const { offset, length } = levels[0]!
    result.set(decode('DXT1', size, size, native.subarray(offset, offset + length)).rgba, start)
    start += size * size * 4
  }
  return result
}

// Filter the original light field, not the previously quantized DXT level.
// These four opaque sprites use additive RGB. No alpha weighting or cutout.
function reduce(input: Uint8Array, side: number) {
  const lower = new Uint8Array(side * side)
  for (let y = 0, i = 0; y < side; y += 2) for (let x = 0; x < side; x += 2, i += 4) {
    const a = (y * side + x) * 4, b = a + side * 4
    for (let c = 0; c < 3; c++) lower[i + c] =
      (input[a + c]! + input[a + 4 + c]! + input[b + c]! + input[b + 4 + c]! + 2) >> 2
    lower[i + 3] = 255
  }
  return lower
}

const cache = new Map<MarkerPart, { key: string; chain: Uint8Array }>()
function encode(settings: MarkerSettings) {
  if (standardMarker(settings)) return stock()
  const output = new Uint8Array(reference.size)
  for (const { part, size, levels } of profile) {
    const key = JSON.stringify([settings.preset, settings.colors[part], settings.visible[part], settings.brightness,
      settings.size, part === 'glow' || part === 'flash' ? settings[part] : null])
    const first = levels[0]!, last = levels.at(-1)!
    const saved = cache.get(part)
    if (saved?.key === key) {
      output.set(saved.chain, first.offset)
      continue
    }
    const chain = stock().slice(first.offset, last.offset + last.length)
    let rgba: Uint8Array | undefined
    for (const { offset, length, side } of levels) {
      const blocks = stock().subarray(offset, offset + length)
      const base = decode('DXT1', side, side, blocks)
      if (!rgba) {
        rgba = paintMarker(part, settings, size, base.rgba)
        if (rgba === base.rgba) break // keep every authored mip, not just level zero
      } else rgba = reduce(rgba, side * 2)
      const compressed = encodeChanges('DXT1', blocks, base, { ...base, rgba })
      chain.set(compressed, offset - first.offset)
    }
    cache.set(part, { key, chain })
    output.set(chain, first.offset)
  }
  return output
}

export function demoMarker(settings: MarkerSettings | null) {
  return unpack(settings ? encode(parseMarker(settings)) : stock())
}
export function matchesMarker(native: Uint8Array, settings: MarkerSettings) {
  return same(native, encode(parseMarker(settings)))
}

function inspect(bytes: Uint8Array) {
  if (bytes.length !== fileSize) throw failure('Неверный размер ' + filename + '.', 'Invalid size for ' + filename + '.')
  const spans = manifest(openUtx(filename, bytes))
  if (spans.length !== reference.offsets.length || spans.some((s, i) => s.offset !== reference.offsets[i])) throw invalid()
  const native = new Uint8Array(reference.size)
  let offset = 0
  for (const span of spans) {
    native.set(readLevel(filename, bytes, span.offset, span.length), offset)
    offset += span.length
  }
  return { native, spans }
}

export function openMarker(input: Uint8Array) {
  // Retain a snapshot, never a view into a caller-owned mutable buffer.
  if (!(input instanceof Uint8Array) || input.length !== fileSize) throw invalid()
  const source = new Uint8Array(input)
  const { native, spans } = inspect(source)
  function build(settings: MarkerSettings) {
    const intended = encode(parseMarker(settings))
    const bytes = source.slice()
    let cursor = 0
    // Use the SDK's native block writer so that Standard can put back the
    // exact authored BC1 payload, including the 2x2 and 1x1 tail blocks.
    for (const { offset, length } of spans) {
      writeLevel(filename, bytes, offset, intended.subarray(cursor, cursor + length))
      cursor += length
    }
    if (!same(inspect(bytes).native, intended)) throw invalid()
    return bytes
  }
  return { standard: same(native, stock()), pixels: unpack(native), native, build }
}
