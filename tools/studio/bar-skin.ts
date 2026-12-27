import type { UtxPackage } from 'utx-engine'
import { frameBytes, strips } from '../../src/bars/profile.ts'

// Read-only for the gauge editor; frame/track materials belong to the window theme.
export type BarSkin = {
  tracks: Uint8Array
  numbers: Uint8Array
  window: Uint8Array
  top: Uint8Array
  tile: Uint8Array
  bottom: Uint8Array
  close: Uint8Array
  horizontal: Uint8Array
  vertical: Uint8Array
}
export type BarView = {
  fill: Uint8Array
  skin: BarSkin
}

export function readBarSkin(pkg: UtxPackage): BarSkin {
  const sources = new Map(pkg.textures.map(t => [t.path.toLowerCase(), t]))
  return collect((path, w, h) => {
    const t = sources.get(path.toLowerCase())
    if (!t || t.width !== w || t.height !== h) return new Uint8Array()
    return pkg.pixels(t.path).rgba
  })
}

export function previewSkin(base: BarSkin, lookup: (path: string) => Uint8Array | undefined) {
  const view: BarSkin = collect(path => lookup(path) ?? new Uint8Array(), base.tracks)
  for (const k of Object.keys(view) as (keyof BarSkin)[]) if (!view[k].length) view[k] = base[k]
  return view
}

function collect(pixels: (path: string, width: number, height: number) => Uint8Array, fallback?: Uint8Array) {
  const tracks = new Uint8Array(frameBytes)
  let valid = true
  for (const tile of strips) {
    // The main XP track shares its ends with the vitality indicator.
    const wrap = tile.group === 'main' && tile.stat === 'exp' && tile.part !== 'center'
    const path = tile.path.replace(/_[^_]+$/, (suffix) => (wrap ? '_LifeForce_bg' : '_bg') + suffix)
    const image = pixels(path, tile.width, tile.height)
    if (!image.length && fallback?.length === frameBytes) {
      tracks.set(fallback.subarray(tile.offset, tile.offset + tile.length), tile.offset)
      continue
    }
    if (!image.length) { valid = false; break }
    tracks.set(image, tile.offset)
  }
  return {
    tracks: valid ? tracks : new Uint8Array(),
    numbers: pixels('Misc.MISC_DF_StatusNumber', 256, 16),
    window: pixels('Windows.Windows_DF_Small_Vertical_SizeControl_Bg', 32, 16),
    top: pixels('Frames.Frame_DF_Ver_Small_Top', 16, 8),
    tile: pixels('Frames.Frame_DF_Ver_Small_Tile', 16, 8),
    bottom: pixels('Frames.Frame_DF_Ver_Small_Bottom', 16, 8),
    close: pixels('Frames.frames_df_btn_close', 16, 16),
    horizontal: pixels('Divider.Divider_DF_Ver', 16, 4),
    vertical: pixels('Divider.Divider_DF', 4, 16),
  }
}
