import { createUtx, inspectAuthoredUtx, openUtx, type Pixels } from 'utx-engine'
import { readFragment, resize, type Fit } from 'utx-engine/transfer'
import { digest } from '../deploy/files.ts'

import { packageFile } from './names.ts'
export { packageName, packageFile } from './names.ts'

export function iconFromPng(png: Uint8Array, size: 32 | 64, fit: Fit = 'fit', smooth = true): Pixels {
  if (size !== 32 && size !== 64) throw new RangeError('Expected 32 or 64 pixel icons')
  const src = readFragment(png)
  if (!('rgba' in src)) throw new Error('Expected a colour PNG, not a height map')
  const out = resize(src, size, size, fit, smooth)
  if (!('rgba' in out)) throw new Error('Invalid PNG conversion')
  return out
}

export function copyIcon(image: Pixels, size: 32 | 64) {
  if (image.width !== size || image.height !== size || !(image.rgba instanceof Uint8Array) ||
    image.rgba.length !== size * size * 4) throw new Error('Expected RGBA icon of size ' + size)
  return { width:size, height:size, rgba:new Uint8Array(image.rgba) }
}

/** Rebuild the live set, not a growing archive. A hash names content, never a
 * particular skill. One cell can later diverge without modifying another one. */
export async function buildIconPackage(images: readonly Pixels[]) {
  if (!images.length) throw new Error('Cannot create an empty skill icon package')
  const inputs = images.map(image => copyIcon(image,32))
  const unique = new Map<string, { image: Pixels; hash: string }>()
  const paths: string[] = []
  for (const image of inputs) {
    const hash = await digest(image.rgba)
    const path = 'I_' + hash.slice(0,32)
    const existing = unique.get(path)
    if (existing && !image.rgba.every((v,i) => existing.image.rgba[i] === v))
      throw new Error('Icon name collision: ' + path)
    if (!existing) unique.set(path, { image, hash })
    paths.push(path)
  }
  const keys = [...unique.keys()].sort()
  const sources = keys.map(path => ({ path, format:'RGBA8', image:unique.get(path)!.image, mips:'full' } as const))
  const identity = 'ProAtHome_Icons/1/32/RGBA8/full:' + keys.map(k => unique.get(k)!.hash).join(':')
  const guid = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity)),0,16)
  const { bytes } = createUtx(packageFile, sources, { guid })
  const inventory = inspectAuthoredUtx(packageFile, bytes)
  const pkg = openUtx(packageFile, bytes)
  if (inventory.length !== sources.length || pkg.otherExports) throw new Error('Unexpected package exports')
  for (const { path, image } of sources) {
    const info = pkg.texture(path)
    if (info.format !== 'RGBA8' || info.width !== 32 || info.height !== 32 || info.levels.length !== 6 ||
      !pkg.pixels(path).rgba.every((v,i) => v === image.rgba[i])) throw new Error('Invalid icon: ' + path)
    for (let mip = 1; mip < info.levels.length; mip++) pkg.pixels(path, mip)
  }
  return { bytes, paths, textureCount: sources.length }
}
