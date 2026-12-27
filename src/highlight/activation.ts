import { squarePosition, sweep, wave, wrap } from './light.ts'

// One-shot AutoShotItemWnd.shotactivate in patch.utx. The native widget
// is 64², centred on a 28² panel with a 26² icon. Cadence belongs to the game.
export const activationDesigns = ['flash', 'rim', 'glint', 'ring', 'sparks', 'veil'] as const
export type ActivationDesign = typeof activationDesigns[number]
export type ActivationSettings = {
  design: ActivationDesign
  color: string
  accent: string
  opacity: number
  size: number
  thickness: number
  inward: boolean
}

const palette: Record<ActivationDesign, readonly [string, string, number]> = {
  flash: ['#F9A23F', '#FFF5C9', 2],
  rim: ['#5C9AE3', '#EAF8FF', 1.5],
  glint: ['#A2BBD5', '#FFFFFF', 2],
  ring: ['#36C7A7', '#DEFFC3', 1.5],
  sparks: ['#F36525', '#FFE689', 2],
  veil: ['#995DE0', '#EFCCFF', 2],
}

export function activationDefaults(design: ActivationDesign): ActivationSettings {
  const [color, accent, thickness] = palette[design]
  return { design, color, accent, opacity: 100, size: 100, thickness, inward: false }
}

const { abs, max, min, hypot, cos, sin, exp, PI } = Math
const sat = (n: number) => min(1, max(0, n))
const gauss = (n: number) => exp(-n * n)
type Field = (x: number, y: number) => readonly [number, number]

// All particles and their trails follow deterministic paths. Measure the
// launch radius from the side of the panel, not from an inscribed circle.
function sparks(t: number, scale: number, width: number): Field {
  const motes = Array.from({ length: 22 }, (_, i) => {
    const a = i * 2.4 + .11 * sin(i * 5 + 1)
    const u = sat((t - (i * 3 % 7) * .017) * 1.06)
    const dx = cos(a), dy = sin(a)
    const start = 14 / max(abs(dx), abs(dy))
    const speed = (.78 + .22 * cos(i * 3.1)) * scale
    const radius = start + (29 - start) * speed * u * (1.84 - .84 * u)
    const lift = (2.4 + .8 * cos(i)) * u * u
    return {
      dx, dy, x: radius * dx, y: radius * dy - lift,
      length: (3 + 3 * speed) * (1.1 - .49 * u),
      bright: (.73 + .24 * cos(7 * u + i)) * sat(u * 12),
      weight: .27 + width * (.15 + .06 * (i % 3)),
    }
  })
  return (x, y) => {
    const edge = max(abs(x), abs(y)) - 14
    let light = .44 * gauss(edge / (1.7 + width))
    let core = .27 * gauss(edge / (.6 + width * .23))
    for (const s of motes) {
      const px = x - s.x, py = y - s.y
      if (abs(px) > 8 || abs(py) > 8) continue
      const along = px * s.dx + py * s.dy, across = px * s.dy - py * s.dx
      const trail = sat(1 + along / s.length) * sat(1 - along)
      const point = gauss(across / s.weight)
      light += s.bright * (.7 * trail * gauss(across / (s.weight + .4)) + .35 * gauss(hypot(px, py) / 2.2))
      core += s.bright * point * (gauss(along / (s.weight + .57)) + .64 * trail)
    }
    return [light, core]
  }
}

function field({ design, thickness: width, size }: ActivationSettings, t: number): Field {
  const scale = size / 100, travel = t * (2 - t) * scale
  switch (design) {
    case 'flash': {
      // Four fans of gold light open along the diagonals. Their roots stay
      // attached to the bevel while the narrow tips move outwards.
      const spread = (2.1 + width) * (.76 + .51 * travel)
      const reach = 2.4 + travel * (6.6 + width)
      return (x, y) => {
        const a = abs(x), b = abs(y), edge = max(a,b) - 14
        const cross = abs(a - b), along = (a + b) / 2 - 14
        const fall = gauss(max(0, along) / reach)
        const fan = gauss(cross / (2 + width * 1.4)) + .56 * gauss((cross - 5) / 1.18)
        const flare = fall * fan * sat(1 + along / 4)
        const halo = gauss(edge / spread)
        const rim = gauss((edge - .6 * travel) / (.55 + .44 * width))
        return [.4 * halo + .37 * flare, .58 * rim + .68 * flare * gauss(cross / 1.55)]
      }
    }
    case 'rim': {
      // Close-fitting double moulding. Two opposed glints travel along
      // a chamfered edge without spreading into neighbouring shot cells.
      const radius = 14.3 + .72 * travel
      return (x, y) => {
        const a = abs(x), b = abs(y)
        const d = max(a, b, (a + b + 1.7 * scale) / 2) - radius
        const shine = wave(2 * squarePosition(x,y) - t - .21) ** 2
        const reflection = .25 + .39 * shine + .18 * (x - y) / 28
        const rim = gauss(d / (.44 + .35 * width))
        const echo = gauss((d - 2.25 * scale) / (.37 + .15 * width))
        return [(.49 + .21 * shine) * gauss(d / (1 + width)),
          (.47 + reflection) * rim + reflection * echo]
      }
    }
    case 'glint': {
      // A pair of specular highlights follow the square at constant speed.
      // The short exposure softens their motion; the rim itself stays sharp.
      const centre = .5 * (t - .25)
      const glint = 1 - .22 * t
      return (x, y) => {
        const edge = max(abs(x), abs(y)) - 14.8
        const distance = wrap(2 * (squarePosition(x,y) - centre)) * 59.2
        const light = glint * sweep(distance, 7.5 * scale + 1.2, 1.9)
        const flare = gauss(distance / (1.1 + width)) * gauss(edge / (6.2 * scale))
        const lip = gauss(edge / (.64 + width * .31))
        return [(.18 + .62 * light) * gauss(edge / (2.1 + width)) + .37 * flare,
          (.16 + 1.15 * light) * lip + .75 * flare]
      }
    }
    case 'ring': {
      // One outward wave with a fading inner reflection. Both arcs move
      // together, leaving the central item and its quantity uncovered.
      const radius = 18.1 + 8.5 * travel
      return (x, y) => {
        const d = hypot(x, y) - radius
        const glimmer = wave(2 * Math.atan2(y,x) / (2 * PI) - .8 * t)
        const trail = .37 * gauss((d + 1.25) / (1.8 + width))
        const echo = gauss((d + 2.7 * scale) / (.38 + width * .18))
        return [trail, (.61 + .34 * glimmer) * gauss(d / (.37 + width * .49)) + .4 * (1 - glimmer) * echo]
      }
    }
    case 'sparks': return sparks(t, scale, width)
    case 'veil': {
      // Two curved, interleaved ribbons drift apart. The inner glow binds
      // them to the item; the outer edge is diffuse instead of a hard ring.
      const radius = 16.8 + 4.1 * travel
      return (x, y) => {
        const angle = Math.atan2(y, x)
        const curl = 2 * angle - 4.5 * t
        const lift = sin(curl) + .38 * sin(5 * angle + 3 * t)
        const d = hypot(x, y) - radius
        const a = d - 2.4 * lift * scale, b = d + 2 * cos(curl + .8) * scale
        const edge = max(abs(x), abs(y)) - 14
        const shine = .5 + .5 * cos(curl)
        const halo = .17 * gauss(edge / (1.6 + width))
        const mist = (.13 + .24 * shine) * gauss(a / (1.8 + width)) + .18 * gauss(b / (1.5 + width))
        const thread = .55 * shine * gauss(a / (.53 + width * .52))
        return [halo + mist, thread + .4 * (1 - shine) * gauss(b / (.51 + width * .32))]
      }
    }
  }
}

const ink = (hex: string) => {
  if (!/^#[a-f0-9]{6}$/i.test(hex)) throw new RangeError('Activation color')
  const n = parseInt(hex.slice(1), 16)
  return [n >> 16, n >> 8 & 255, n & 255] as const
}

export function validateActivation(settings: ActivationSettings) {
  const { size, thickness, opacity } = settings
  if (!activationDesigns.includes(settings.design) ||
    typeof settings.inward !== 'boolean' || ![size, thickness, opacity].every(Number.isFinite) ||
    size < 50 || size > 120 || thickness < 1 || thickness > 3 || opacity < 0 || opacity > 100) {
    throw new RangeError('Activation settings')
  }
}

export function renderActivation(settings: ActivationSettings, frame: number): Uint8Array {
  if (!Number.isInteger(frame) || frame < 0 || frame > 9) throw new RangeError('Activation frame')
  validateActivation(settings)
  const { opacity } = settings
  const main = ink(settings.color), accent = ink(settings.accent)
  const out = new Uint8ClampedArray(64 * 64 * 4)
  if (frame === 0 || frame === 9 || !opacity) return new Uint8Array(out.buffer)
  const t = (settings.inward ? 9 - frame : frame) / 9
  const sample = field(settings, t)
  const envelope = opacity / 100 * sin(PI * t) ** 1.45
  // 2×2 subpixel sampling in premultiplied space, stored as straight RGBA.
  for (let y = 0, i = 0; y < 64; y++) for (let x = 0; x < 64; x++, i += 4) {
    const edge = max(abs(x - 31.5), abs(y - 31.5))
    if (edge < 13 || edge > 31) continue
    let base = 0, tip = 0
    for (let v = y - 31.75; v < y - 31; v += .5) for (let u = x - 31.75; u < x - 31; u += .5) {
      const [color, highlight] = sample(u, v)
      const b = sat(highlight)
      base += sat(color) * (1 - b)
      tip += b
    }
    const a = base + tip
    const alpha = Math.round(a * 255 / 4 * envelope * sat((31.5 - edge) * .5))
    if (!alpha) continue
    for (let c = 0; c < 3; c++) out[i + c] = (base * main[c]! + tip * accent[c]!) / a
    out[i + 3] = alpha
  }
  return new Uint8Array(out.buffer)
}
