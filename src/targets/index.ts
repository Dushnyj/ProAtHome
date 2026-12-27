import { unzlibSync } from 'fflate'
import { openUtx, type TextureEdit, type UtxPackage } from 'utx-engine'
import profile from '../../assets/targets/standard.json' with { type: 'json' }
import { failure } from '../messages.ts'
import { filename, fileSize, frameBytes, levelBytes, manifest, originalHash, paths } from './profile.ts'
import { parseTargets, standardIndicator, states, untouchedIndicator, type State, type TargetSettings } from './settings.ts'
import { render } from './render.ts'

function loadIcon(state: State) {
  const asset = profile.icons[state]
  const unpack = (data: string) => unzlibSync(Uint8Array.from(atob(data), c => c.charCodeAt(0)))
  const level = unpack(asset.level)
  const pixels = unpack(asset.pixels)
  if (profile.source !== originalHash || asset.path !== paths[state] ||
      level.length !== levelBytes || pixels.length !== frameBytes)
    throw failure('Повреждён эталон индикаторов цели.', 'The target indicator reference is corrupt.')
  return { level, pixels }
}
const icons = new Map(states.map(state => [state, loadIcon(state)]))

function standard(state: State) {
  const icon = icons.get(state)
  if (!icon) throw failure('Неизвестный индикатор цели.', 'Unknown target indicator.')
  return icon.pixels.slice()
}

export function demoTarget(settings: TargetSettings | null, state: State) {
  const stock = standard(state)
  return settings === null ? stock : render(stock, parseTargets(settings)[state], state)
}

// A least-squares DXT5 fit can turn alpha 0 into a faint square. For blocks
// crossing the silhouette, supply an exactly representable ramp anchored at
// zero. Only alpha is conditioned; the SDK remains the sole encoder.
function preserveCutout(rgba: Uint8Array) {
  for (let y = 0; y < 32; y += 4) for (let x = 0; x < 32; x += 4) {
    let low = 255, high = 0
    const first = 4 * (y * 32 + x) + 3
    for (let row = first; row < first + 4 * 128; row += 128) {
      for (let i = row; i < row + 16; i += 4) {
        low = Math.min(low, rgba[i]!)
        high = Math.max(high, rgba[i]!)
      }
    }
    if (low || !high) continue
    for (let row = first; row < first + 4 * 128; row += 128) {
      for (let i = row; i < row + 16; i += 4) {
        rgba[i] = Math.round(Math.round(rgba[i]! * 7 / high) * high / 7)
      }
    }
  }
  return rgba
}

export function openTargets(input: Uint8Array, take?: (pkg: UtxPackage) => void) {
  if (!(input instanceof Uint8Array) || input.length !== fileSize) {
    throw failure('Неверный размер L2UI.utx.', 'Invalid file size for L2UI.utx.')
  }
  const source = new Uint8Array(input)
  const incoming = openUtx(filename, source)
  if (incoming.container !== profile.container) {
    throw failure('Неподдерживаемая версия L2UI.utx.', 'Unsupported version of L2UI.utx.')
  }
  const objects = manifest(incoming)
  take?.(incoming)
  const originals = new Map(states.map((state, i) => [state, incoming.pixels(objects[i]!.path).rgba]))
  const native = objects.map(t => {
    const { offset, length } = t.levels[0]!
    return source.slice(offset, offset + length)
  })
  // Seed the SDK with the original levels, not the incoming mod. In particular,
  // DXT blocks which the SDK elects to preserve must also come from clean stock.
  let isStandard = true
  for (const [i, t] of objects.entries()) {
    const { offset } = t.levels[0]!
    const { level } = icons.get(states[i]!)!
    if (level.some((byte, j) => byte !== source[offset + j])) isStandard = false
    source.set(level, offset)
  }
  const clean = isStandard ? incoming : openUtx(filename, source)

  function edit(s: TargetSettings, state: State): TextureEdit {
    const rgba = preserveCutout(render(standard(state), s[state], state))
    return { path: paths[state], image: { width: 32, height: 32, rgba } }
  }

  function preview(settings: TargetSettings | null, state: State) {
    const original = originals.get(state)
    if (!original) throw failure('Неизвестный индикатор цели.', 'Unknown target indicator.')
    if (settings === null) return original.slice()
    const s = parseTargets(settings)
    if (untouchedIndicator(s[state])) return original.slice()
    return standardIndicator(s[state]) ? standard(state) : clean.preview(edit(s, state)).rgba
  }

  // Collect ownership before assembling the shared L2UI package. Seed only
  // selected symbols; no other levels (including foreign icons) are touched.
  function collect(s: TargetSettings) {
    const selected = states.filter(state => !untouchedIndicator(s[state]))
    const changes = selected.filter(state => !standardIndicator(s[state])).map(state => edit(s, state))
    return {
      paths: selected.map(state => paths[state]),
      changes,
      prepare(bytes: Uint8Array) {
        for (const state of selected) {
          const { offset } = objects[states.indexOf(state)]!.levels[0]!
          bytes.set(icons.get(state)!.level, offset)
        }
      },
    }
  }

  async function build(settings: TargetSettings) {
    const s = parseTargets(settings)
    const { changes } = collect(s)
    const { bytes } = clean.build(changes)
    // A card left at "unchanged" owns no pixels. Restore its exact input
    // blocks rather than decoding and recompressing a third-party icon.
    for (const [i, state] of states.entries()) {
      if (untouchedIndicator(s[state])) bytes.set(native[i]!, objects[i]!.levels[0]!.offset)
    }
    // A standard emblem bypasses re-encoding. Check those bytes too, as well
    // as all non-target data and each decoded result against the user preview.
    const spans = objects.map(t => t.levels[0]!).sort((a, b) => a.offset - b.offset)
    const corrupt = () => failure('Ошибка проверки сборки L2UI.utx.', 'L2UI.utx verification failed.')
    if (bytes.length !== source.length) throw corrupt()
    let end = 0
    function verifyGap(limit: number) {
      if (end > limit || limit > source.length) throw corrupt()
      for (let i = end; i < limit; i++) if (bytes[i] !== source[i]) throw corrupt()
    }
    for (const { offset, length } of spans) {
      verifyGap(offset)
      end = offset + length
    }
    verifyGap(source.length)
    const after = openUtx(filename, bytes)
    for (const [i, state] of states.entries()) {
      if (standardIndicator(s[state]) || untouchedIndicator(s[state])) {
        const { offset, length } = objects[i]!.levels[0]!
        const expected = untouchedIndicator(s[state]) ? native[i]! : source.subarray(offset, offset + length)
        if (expected.some((value, j) => bytes[offset + j] !== value)) throw corrupt()
      }
      const expected = preview(s, state)
      if (after.pixels(paths[state]).rgba.some((b, j) => b !== expected[j])) throw corrupt()
    }
    return bytes
  }

  const layer = (settings: TargetSettings) => collect(parseTargets(settings))
  return Object.freeze({ standard: isStandard, preview, layer, build })
}
