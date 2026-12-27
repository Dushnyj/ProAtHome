import type { Settings } from '../../src/cooldown/settings.ts'
import { steps } from '../../src/cooldown/profile.ts'
import { writeLabel } from '../../src/cooldown/raster.ts'

// During playback only. Interpolate the actual two decoded overlays in
// premultiplied alpha so that transparent texels cannot darken the moving line.
export function interpolate(out: Uint8ClampedArray, a: Uint8Array, b: Uint8Array,
  s: Settings, frame: number, fraction: number) {
  const from = Math.floor(frame * 100 / steps)
  const to = Math.floor((frame + 1) * 100 / steps)
  let fixed: Uint8Array | undefined
  if (s.numbers !== 'none' && from !== to) {
    // Keep digits, stroke and shadow discrete, even on a 30-second preview.
    fixed = new Uint8Array(a.length)
    writeLabel(fixed, s, from)
    writeLabel(fixed, s, to)
  }
  out.set(a)
  for (let i = 0; i < a.length; i += 4) {
    if (fixed?.[i + 3]) continue
    const left = a[i + 3]! * (1 - fraction)
    const right = b[i + 3]! * fraction
    const alpha = left + right
    out[i + 3] = alpha
    if (!alpha) continue
    for (let c = i; c < i + 3; c++) out[c] = (left * a[c]! + right * b[c]!) / alpha
  }
}
