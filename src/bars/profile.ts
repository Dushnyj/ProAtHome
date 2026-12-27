import type { UtxPackage } from 'utx-engine'
import { failure } from '../messages.ts'
import { groups, stats, type Group, type Stat } from './settings.ts'

export const filename = 'L2UI_CT1.utx'
export const originalHash = 'a54f5c63376cfc382d5576cf0ae865c5452da755a051eefdda486215aa46e82e'
export const fileSize = 80837058
export const heights = { main: 16, party: 8, compact: 8, pet: 4 } as const
const prefixes = { main: 'Large_', party: '', compact: 'Small_', pet: 'Pet_' }
const parts = ['left', 'center', 'right'] as const
type Strip = Readonly<{
  group: Group
  stat: Stat
  part: typeof parts[number]
  path: string
  width: 4
  height: number
  offset: number
  length: number
}>

// Offsets are relative to the small decoded RGBA frame, never to the UTX.
// A single manifest fixes the order for the reference, preview and SDK edits.
function layout() {
  const tiles: Strip[] = []
  let offset = 0
  for (const group of groups) {
    const height = heights[group], length = 4 * height * 4
    for (const stat of stats[group]) for (const part of parts) {
      const field = group === 'main' || group === 'party' ? stat.toUpperCase() : stat
      const suffix = part[0]!.toUpperCase() + part.slice(1)
      const path = 'Gauges.Gauge_DF_' + prefixes[group] + field + '_' + suffix
      tiles.push(Object.freeze({ group, stat, part, path, width: 4, height, offset, length }))
      offset += length
    }
  }
  return { strips: Object.freeze(tiles), frameBytes: offset }
}
export const { strips, frameBytes } = layout()

export function readBars(pkg: UtxPackage) {
  if (pkg.container !== 'GamekitData121' || pkg.version !== 125 || pkg.licensee !== 38) {
    throw failure('Несовместимый формат L2UI_CT1.utx.', 'Incompatible L2UI_CT1.utx format.')
  }
  const pixels = new Uint8Array(frameBytes)
  const paths = new Map<string, number>()
  for (const t of pkg.textures) {
    const key = t.path.toLowerCase()
    paths.set(key, (paths.get(key) ?? 0) + 1)
  }
  for (const { path, width, height, offset, length } of strips) {
    const t = paths.get(path.toLowerCase()) === 1 && pkg.texture(path)
    if (!t || !t.editable || t.format !== 'RGBA8' || t.width !== width || t.height !== height ||
        t.levels.length !== 1 || t.levels[0]!.length !== length || t.emptyTailLevels) {
      throw failure('Несовместимая полоска в L2UI_CT1.utx: ' + path, 'Incompatible gauge in L2UI_CT1.utx: ' + path)
    }
    pixels.set(pkg.pixels(path).rgba, offset)
  }
  return pixels
}
