// Distances and coverage use the native texel grid. A pass cannot accidentally
// write alpha: only a layer that owns the silhouette may change coverage.
export function cover(distance: number) {
  return Math.min(1, Math.max(0, .5 - distance))
}

export function shader(out: Uint8Array, ramps: Uint8Array) {
  return (i: number, role: number, level: number, coverage = 1) => {
    if (coverage <= 0) return
    const offset = (role + Math.min(255, Math.max(0, Math.round(level)))) * 4
    if (coverage >= 1) {
      out[i] = ramps[offset]!
      out[i + 1] = ramps[offset + 1]!
      out[i + 2] = ramps[offset + 2]!
    } else {
      for (let c = 0; c < 3; c++) {
        const a = out[i + c]!
        out[i + c] = Math.round(a + (ramps[offset + c]! - a) * coverage)
      }
    }
  }
}
