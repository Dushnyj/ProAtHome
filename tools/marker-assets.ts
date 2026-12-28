import { deflateSync, inflateSync } from 'node:zlib'
import type { Plugin } from 'esbuild'
import artwork from '../assets/marker/artwork.json' with { type: 'json' }
import { markerDraftSide, markerSide } from '../src/marker/profile.ts'
import { markerPresets } from '../src/marker/settings.ts'

// Keep the exact integer sum of each area, not an 8-bit thumbnail. Separating
// low and high bytes lets deflate encode the sparse high plane efficiently.
function areaMask(src: string, side: number) {
  const values = inflateSync(Buffer.from(src, 'base64'))
  const scale = side / markerDraftSide
  if (values.length !== side * side || !Number.isInteger(scale) || scale * scale * 255 > 65535)
    throw Error('Invalid marker mask dimensions: ' + side)
  const count = markerDraftSide ** 2
  const planes = Buffer.alloc(count * 2)
  for (let i = 0; i < count; i++) {
    const x = (i % markerDraftSide) * scale
    const y = Math.floor(i / markerDraftSide) * scale
    let total = 0
    for (let dy = 0; dy < scale; dy++) {
      const row = (y + dy) * side + x
      for (let dx = 0; dx < scale; dx++) total += values[row + dx]!
    }
    planes[i] = total & 255
    planes[count + i] = total >> 8
  }
  return deflateSync(planes, { level: 9 }).toString('base64')
}

// The standalone build and the SDK continue to import the original artwork.
// Pages keeps only exact preview areas in its static graph. Named imports are
// resolved at build time, never from user-provided paths or set properties.
export const markerAssets: Plugin = {
  name: 'marker-assets',
  setup(builder) {
    builder.onLoad({ filter: /[\\/]assets[\\/]marker[\\/]artwork\.json$/ }, () => {
      const presets = markerPresets.filter(preset => preset !== 'standard').map(preset => {
        const { ring, arrows } = artwork[preset]
        const draft = { ring: areaMask(ring, markerSide('ring')), arrows: areaMask(arrows, markerSide('arrows')) }
        const path = JSON.stringify('marker-mask:' + preset)
        return JSON.stringify(preset) + ':{draft:' + JSON.stringify(draft) +
          ',load:()=>import(' + path + ').then(m=>m.default)}'
      })
      return { contents: 'export default {' + presets.join(',') + '}', loader: 'js' }
    })
    builder.onResolve({ filter: /^marker-mask:/ }, args => ({
      namespace: 'marker-mask', path: args.path.slice('marker-mask:'.length),
    }))
    builder.onLoad({ namespace: 'marker-mask', filter: /.*/ }, ({ path }) => {
      const preset = markerPresets.find(key => key === path)
      if (!preset || preset === 'standard') throw Error('Unknown marker mask: ' + path)
      return { contents: JSON.stringify(artwork[preset]), loader: 'json' }
    })
  },
}
