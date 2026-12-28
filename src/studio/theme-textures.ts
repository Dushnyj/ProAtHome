import type { Snapshot } from '../sets/index.ts'
import { strips } from '../bars/profile.ts'
import { demoBars } from '../bars/render.ts'
import { demoVitality, vitalityTiles } from '../bars/vitality-render.ts'
import { materials, stockPixels, type Material, type ThemeFile } from '../theme/materials.ts'
import { previewMaterial } from '../theme/index.ts'
import { layers } from '../theme/plan.ts'
import { decodeMacro, macroNative, macroStock } from '../macro-icons/render.ts'
import type { ThemeSettings } from '../theme/settings.ts'
import type { Engine } from './engine.ts'
import type { Texture } from './theme-scenes.ts'

export type Side = 'stock' | 'live' | 'result'
const key = (file: ThemeFile, path: string) => file + '/' + path.toLowerCase()
const index = new Map(materials.map(m => [key(m.file, m.path), m]))
export function tile(bytes: Uint8Array, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const pixels = new Uint8ClampedArray(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.length)
  canvas.getContext('2d')!.putImageData(new ImageData(pixels, width, height), 0, 0)
  return canvas
}

// A group excluded by the user shows the saved backup, not the studio reference.
// Both preview modes and the writer start from exactly the same package layers.
export function pixelsFor(m: Material, engine: Engine | undefined, side: Side, theme: ThemeSettings | null) {
  const skin = engine?.skins.get(m.file)
  if (side === 'result' && theme?.groups[m.group]) return previewMaterial(m, theme)
  const original = side === 'stock' ? undefined : side === 'live' ? skin?.current : skin?.base
  return original?.get(m.path) ?? stockPixels(m)
}

// Offline previews compose the same enabled layers over the built-in reference.
export function previewTextures(engine: Engine | undefined, set: Snapshot, side: Side, single?: ThemeFile,
  extras?: ReadonlyMap<string, HTMLCanvasElement>): Texture {
  const cache = new Map<string, HTMLCanvasElement>()
  const standard = engine && {
    bars: engine.barsStandard, vitality: engine.vitalityStandard, targets: engine.targetsStandard, ...engine.themeStandard,
  }
  const edits = (file: ThemeFile) => side === 'result' && (!single || file === single)
    ? layers(file, set, standard?.[file] ?? true, engine?.skins.get(file)?.base) : null
  const targets = { bars: edits('bars'), vitality: edits('vitality'), chat: edits('chat'), targets: edits('targets'),
    community: edits('community'), tabs: edits('tabs'), olympiad: edits('olympiad') }
  const main = targets.bars?.gauges
  const life = targets.vitality?.gauges
  const fills = main ? demoBars(main) : !engine || side === 'stock' ? demoBars(null) :
    side === 'live' ? engine.barsInstalled?.fill : engine.barsBase?.fill
  const vitality = life ? demoVitality(life.vitality, engine?.vitalityBase) : !engine || side === 'stock' ? demoVitality(null) :
    side === 'live' ? engine.vitalityInstalled : engine.vitalityBase
  return (file, path) => {
    if (path[0] === '@') return extras?.get(side + path)
    const name = key(file, path)
    const saved = cache.get(name)
    if (saved) return saved
    const m = index.get(name)
    let canvas: HTMLCanvasElement | undefined
    if (m) {
      canvas = tile(pixelsFor(m, engine, side, targets[file]?.theme ?? null), m.width, m.height)
    } else if (file === 'vitality' && /^MacroWnd\.MacroIcon\d+$/i.test(path)) {
      const slot = Number(path.slice('MacroWnd.MacroIcon'.length))
      const change = targets.vitality?.macros?.slots.find(s => s.slot === slot)
      const rgba = change ? decodeMacro(macroNative(slot,change.image)) : !engine || side === 'stock' ? macroStock[slot-1] :
        (side === 'live' ? engine.macroInstalled?.[slot-1] : engine.macroBase?.[slot-1]) ?? macroStock[slot-1]
      if (rgba) canvas = tile(rgba,32,32)
    } else if (file === 'bars' && fills) {
      const strip = strips.find(t => t.path.toLowerCase() === path.toLowerCase())
      if (strip) canvas = tile(fills.subarray(strip.offset, strip.offset + strip.length), 4, strip.height)
    } else if (file === 'vitality' && vitality) {
      const t = vitalityTiles.find(t => t.path.toLowerCase() === path.toLowerCase())
      if (t) canvas = tile(vitality.subarray(t.offset, t.offset + t.side * t.side * 4), t.side, t.side)
    }
    if (canvas) cache.set(name, canvas)
    return canvas
  }
}

// Preset cards deliberately show the complete preset, not a mix with disabled groups.
export function sampleTextures(settings: ThemeSettings): Texture {
  const cache = new Map<Material, HTMLCanvasElement>()
  return (file, path) => {
    const m = index.get(key(file, path))
    if (!m) return
    if (!cache.has(m)) cache.set(m, tile(previewMaterial(m, settings), m.width, m.height))
    return cache.get(m)
  }
}
