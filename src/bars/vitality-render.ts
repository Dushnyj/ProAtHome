import { unzlibSync } from 'fflate'
import reference from './vitality.json' with { type: 'json' }
import { failure } from '../messages.ts'
import { parseBar, standardBar, type Bar } from './settings.ts'

export const filename = 'patch.utx'
export const fileSize = 45_870_367
export const originalHash = '776639fef7b1c726e11e703c2733b8f2de17f5289fd6ec8b4bb99cd29d85ef13'

// Packed RGBA frame: three 4x4 fills, five 16x16 level indicators and
// three read-only 4x4 tracks. Only the first two spans are ever written.
const parts = ['Left', 'Center', 'Right'] as const
const tileBytes = 4 * 4 * 4
const iconsOffset = parts.length * tileBytes
const backgroundOffset = iconsOffset + 5 * 16 * 16 * 4
const frameBytes = backgroundOffset + iconsOffset
const gauge = (bg: boolean) => parts.map((part, i) => ({
  path: 'StatusWnd.Gauge_DF_LifeForce_' + (bg ? 'bg_' : '') + part,
  side: 4, offset: (bg ? backgroundOffset : 0) + i * tileBytes, writable: !bg,
}))

export const vitalityTiles = Object.freeze([
  ...gauge(false),
  ...Array.from({ length: 5 }, (_, i) => ({
    path: 'StatusWnd.Icon_df_LifeForce_StatusWnd_0' + (i + 1),
    side: 16, offset: iconsOffset + i * 1024, writable: true,
  })),
  ...gauge(true),
].map(tile => Object.freeze(tile)))

const stock = unzlibSync(Uint8Array.from(atob(reference.rgba), c => c.charCodeAt(0)))
if (reference.source !== originalHash || stock.length !== frameBytes) {
  throw failure('Повреждён эталон виталити.', 'Invalid vitality reference.')
}

const center = tileBytes
const greenMidpoint = (stock[center + 1]! + stock[center + 4 * 4 + 1]!) / 2
export const stockVitalityColor = '#' + Array.from(stock.subarray(center, center + 3),
  c => c.toString(16).padStart(2, '0')).join('').toUpperCase()

// In the reference icons the inactive slots never exceed alpha 176 and the
// illuminated cells start at 230. Always use stock coverage, not the user's tint.
function lit(index: number) {
  const alpha = stock[index + 3]!
  return index < iconsOffset ? alpha !== 0 : alpha >= 230
}

export function demoVitality(settings: Bar | null, base?: Uint8Array) {
  if (base && base.length !== frameBytes) throw failure('Неверный размер кадра виталити.', 'Invalid vitality frame size.')
  if (settings === null) return new Uint8Array(base ?? stock)
  const b = parseBar(settings)
  const out = stock.slice()
  if (base) out.set(base.subarray(backgroundOffset), backgroundOffset)
  if (standardBar(b)) return out

  const tint = parseInt((b.color ?? stockVitalityColor).slice(1), 16)
  const rgb = [tint >> 16, tint >> 8 & 255, tint & 255]
  // Use one relief curve for the two gauge rows and the level cells. Keep
  // highlights on near-black tints and shadows on near-white tints.
  const own = b.color === null && !b.flat
  for (let i = 0; i < backgroundOffset; i += 4) {
    if (!lit(i)) continue
    const light = b.flat ? 0 : (stock[i + 1]! - greenMidpoint) / greenMidpoint
    for (let c = 0; c < 3; c++) {
      const value = Math.min(255, (own ? stock[i + c]! : rgb[c]!) * b.brightness / 100)
      out[i + c] = Math.round(own ? value : value * (1 - Math.abs(light)) + 255 * Math.max(0, light))
    }
    out[i + 3] = Math.round(stock[i + 3]! * b.opacity / 100)
  }
  return out
}
