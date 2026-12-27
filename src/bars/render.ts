import { unzlibSync } from 'fflate'
import reference from './standard.json' with { type: 'json' }
import { failure } from '../messages.ts'
import { frameBytes, originalHash, strips } from './profile.ts'
import { effectiveBar, parseBars, type BarsSettings, type Group, type Stat } from './settings.ts'

const stock = unzlibSync(Uint8Array.from(atob(reference.rgba), c => c.charCodeAt(0)))
if (reference.source !== originalHash || stock.length !== frameBytes) {
  throw failure('Повреждён эталон полосок.', 'The gauge reference is corrupt.')
}

const low = (i: number) => Math.min(stock[i]!, stock[i + 1]!, stock[i + 2]!)
const high = (i: number) => Math.max(stock[i]!, stock[i + 1]!, stock[i + 2]!)

// Each cap and its middle share a tone curve, otherwise the seams change
// brightness. Sample the most saturated body colour for the flat swatch.
function material(group: Group, stat: Stat) {
  const tile = strips.find(t => t.group === group && t.stat === stat && t.part === 'center')!
  let darkest = Infinity, lightest = 0, chroma = -1, sample = 0
  for (let i = tile.offset; i < tile.offset + tile.length; i += 4) {
    if (!stock[i + 3]) continue
    const light = high(i) + low(i)
    darkest = Math.min(darkest, light)
    lightest = Math.max(lightest, light)
    if (high(i) - low(i) > chroma) {
      chroma = high(i) - low(i)
      sample = i
    }
  }
  const color = '#' + Array.from(stock.subarray(sample, sample + 3),
    c => c.toString(16).padStart(2, '0')).join('').toUpperCase()
  return { color, midpoint: (darkest + lightest) / 2, range: Math.max(1, lightest - darkest) }
}

const materials = strips.filter(t => t.part === 'center').map(({ group, stat }) =>
  ({ group, stat, ...material(group, stat) }))

function surface(group: Group, stat: Stat) {
  const m = materials.find(t => t.group === group && t.stat === stat)
  if (!m) throw failure('Неизвестная полоска.', 'Unknown gauge.')
  return m
}

export function stockColor(group: Group, stat: Stat) {
  return surface(group, stat).color
}

export function demoBars(settings: BarsSettings | null) {
  const out = stock.slice()
  if (settings === null) return out
  const s = parseBars(settings)
  for (const { group, stat, offset, length } of strips) {
    const b = effectiveBar(s, group, stat)
    const { color, midpoint, range } = surface(group, stat)
    const tint = parseInt((b.color ?? color).slice(1), 16)
    const rgb = [tint >> 16, tint >> 8 & 255, tint & 255]
    for (let i = offset; i < offset + length; i += 4) {
      if (!stock[i + 3]) continue
      out[i + 3] = Math.round(stock[i + 3]! * b.opacity / 100)
      // Lift highlights towards white and sink shadows towards black. This
      // preserves highlights on black and relief on white, unlike RGB multiply.
      const relief = (high(i) + low(i) - midpoint) / range
      const shade = b.flat ? 0 : Math.max(-.55, Math.min(.4, relief * .6))
      for (let c = 0; c < 3; c++) {
        const original = b.color === null && !b.flat
        const base = Math.min(255, (original ? stock[i + c]! : rgb[c]!) * b.brightness / 100)
        const mixed = base * (1 - Math.abs(shade)) + 255 * Math.max(0, shade)
        out[i + c] = Math.round(original ? base : mixed)
      }
    }
  }
  return out
}
