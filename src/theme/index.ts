import { decode, dxtMipParent, encodeChanges, nextMip } from 'utx-engine/native'
import { materials, native, paint, stockPixels, type Material, type ThemeFile } from './materials.ts'
import type { ThemeSettings } from './settings.ts'

// Only deviations need to cross the worker boundary. Missing pixels mean an
// exact match with the built-in reference, not a transparent texture.
export type Skin = ReadonlyMap<string, Uint8Array>
export type MipTable = ReadonlyMap<string, readonly Uint8Array[]>
export interface SkinView { base: Skin; current: Skin; currentMips: MipTable }
export const forFile = (file: ThemeFile) => materials.filter(m => m.file === file)
export const selected = (m: Material, theme: ThemeSettings | null) => !!theme?.groups[m.group]

// Top-level RGBA alone cannot distinguish an old mip generator, or a
// partially restored small button. Reproduce the SDK's quantized parents;
// even 2×2 and 1×1 DXT levels occupy full blocks.
export function matchLevels(m: Material, theme: ThemeSettings, observed: MipTable) {
  if (!m.mips?.length) return true
  const chain = observed.get(m.path)
  if (!chain || chain.length !== m.mips.length + 1) return false
  const expected = encodeLevels(m, theme)
  return expected.every((level, i) => {
    const actual = chain[i]!
    return actual.length === level.length && level.every((v, j) => v === actual[j])
  })
}

export function encodeLevels(m: Material, theme: ThemeSettings): Uint8Array[] {
  const count = 1 + (m.mips?.length ?? 0)
  const levels: Uint8Array[] = []
  let src = native(m)
  let old = decode(m.format, m.width, m.height, src)
  let next = { ...old, rgba: paint(m, theme) }
  for (let i = 0; i < count; i++) {
    const encoded = encodeChanges(m.format, src, old, next)
    levels.push(encoded)
    if (i === count - 1) break
    const parent = m.format === 'RGBA8' ? next : dxtMipParent(m.format, src, encoded, old, next)
    src = native(m, i + 1)
    const child = decode(m.format, Math.max(1, old.width >> 1), Math.max(1, old.height >> 1), src)
    next = nextMip(old, parent, child, m.format)
    old = child
  }
  return levels
}

// Use the same clean input blocks as the package assembler. In particular
// BC2/BC3 must not retain blocks from another user's mod on identical pixels.
export function previewMaterial(m: Material, theme: ThemeSettings) {
  const rgba = paint(m, theme)
  if (m.format === 'RGBA8' || rgba === stockPixels(m)) return rgba
  const { width, height, format } = m
  const source = { width, height, rgba: stockPixels(m) }
  const bytes = encodeChanges(format, native(m), source, { width, height, rgba })
  return decode(format, width, height, bytes).rgba
}
