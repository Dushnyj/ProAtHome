import { bell, clamp, slotPainter, squarePosition, sweep, tau, wave, wrap } from './light.ts'
import { validatePersistent, type PersistentDesign, type PersistentSettings } from './persistent.ts'
import { highlightProfile } from './profile.ts'

// Keep the v12 preset keys and parameter shapes. The smaller auto-shot and
// the archival G series have their own optics, palettes and timing.
export function skillDefaults(design: PersistentDesign): PersistentSettings {
  const edge = { opacity: 100, thickness: 1, inset: 0, shade: 0, keyline: '#15151D' }
  switch (design) {
    case 'outline': return { ...edge, design, color: '#E2AA4F', accent: '#FFFAD4', keyline: '#37220E' }
    case 'corners': return { ...edge, design, color: '#36CFB6', accent: '#D5FFF3', length: 10, thickness: 2 }
    case 'bevel': return { ...edge, design, color: '#7991AF', accent: '#F3FAFF', keyline: '#171D2C', shade: 4 }
    case 'shade': return { ...edge, design, color: '#9261E8', accent: '#F1DEFF', shade: 16 }
    case 'underline': return { ...edge, design, color: '#FF9226', accent: '#FFF7A4', thickness: 2 }
    case 'pulse': return { ...edge, design, color: '#F44837', accent: '#FFE7AD', minimum: 42, shade: 3 }
    case 'flow': return { ...edge, design, color: '#229DEB', accent: '#BFFFFF', strength: 100, reverse: false }
    case 'comet': return { ...edge, design, color: '#FF8524', accent: '#FFFAD1', trail: 44, reverse: false, shade: 4 }
    case 'glint': return { ...edge, design, color: '#80C9ED', accent: '#FAFFFF', width: 10,
      strength: 92, reverse: false, shade: 5 }
    case 'reflection': return { ...edge, design, color: '#4AC883', accent: '#E0FFB6',
      strength: 100, reverse: false, shade: 3 }
  }
}

const { size, count } = highlightProfile.silver
const { abs, max, min, sin, cos } = Math

export function renderSkill(s: PersistentSettings, frame: number) {
  if (!Number.isInteger(frame) || frame < 0 || frame >= count) throw RangeError('Invalid skill frame')
  validatePersistent(s, size)
  const { ink, key, render } = slotPainter(s, size)
  const t = ('reverse' in s && s.reverse ? (count - frame) % count : frame) / count
  const r = size / 2 - s.inset, w = s.thickness
  const strength = 'strength' in s ? s.strength / 100 : 1
  const breath = wave(t - .29)
  const centre = .72 * r * sin(tau * (t - .08))

  function paint(x: number, y: number) {
    const u = r - .5 - abs(x), v = r - .5 - abs(y)
    const d = min(u, v), corner = max(u, v)
    const bottom = r - .5 - y
    switch (s.design) {
      case 'outline': {
        // Two long highlights travel half a perimeter per cycle.
        if (d > w + 3) break
        const light = sweep(wrap(2 * squarePosition(x,y) - t - .09) * 4 * r, 6, 1.6)
        if (d === w) key(.76)
        if (d < w) ink(.93, .08 + .92 * light)
        else ink(.56 * light * bell((d - w) / 1.9), .32 * light)
        break
      }
      case 'corners': {
        // Each pair catches light in turn. Cut the mitre one pixel in and
        // taper the ends instead of stretching a low-resolution L shape.
        if (corner > s.length || d > w + 2) break
        const lift = wave(t + (x * y > 0 ? .08 : .58))
        const reach = s.length * (.8 + .2 * lift)
        const tip = clamp(reach - corner)
        const lineWidth = w - (w - 1) * (corner / s.length) ** 2
        const cut = u + v < w - 1
        const lobe = bell((corner - lift * reach) / 3.2)
        if (cut || d === w) key(.64 * tip)
        else if (d < w) key(.64 * clamp(1 - abs(corner - reach)))
        if (!cut) {
          ink(.38 * tip * lobe * bell(d / (w + 1)))
          ink(tip * clamp(lineWidth - d), .12 + .82 * lobe)
        }
        break
      }
      case 'bevel': {
        // Raised steel, with a diagonal seam at each joint. A wide softbox
        // rocks over the bevel without sweeping over the skill artwork.
        if (d > w + 2) break
        const top = u < v ? x < 0 : y < 0
        const shine = bell((x - .52 * y - 1.6 * centre) / 7.5)
        if (d === 0 || d === w + 2) key(.83)
        else if (u === v) ink(.99, .75 + .25 * shine)
        else if (d <= w) ink(.98, (top ? .48 : .06) + .85 * shine)
        else {
          key(.89)
          ink((top ? .23 : .54) + .42 * shine, .54 * shine)
        }
        break
      }
      case 'shade': {
        // A shallow, rising arc dissolves before the next tide appears.
        const h = (t + .17) % 1
        const lift = 1.8 + .034 * x * x + 7 * h
        const crest = 1 - wave(h)
        const light = crest * bell((bottom - lift) / 1.38)
        if (d === w) key(.54)
        if (d < w) ink(.57 + .43 * bell(bottom / 9), .14 + .66 * crest * bell((bottom - lift) / 3))
        ink((.48 + .27 * breath) * bell(bottom / (w + 4)))
        ink(.68 * light, .79)
        break
      }
      case 'underline': {
        // A warm travelling core on a short lower rail. Its shoulders
        // turn upwards so it is still visible under a shortcut number.
        const shoulder = clamp(1 - (bottom - w + 1) / 6)
        if (!shoulder) break
        const light = sweep(x - centre, 4.7, 1.3)
        if (d === w) key(.86 * shoulder)
        if (d < w) ink(shoulder, .1 + .26 * (bottom === 0 ? 1 : 0) + .86 * light)
        else ink(shoulder * (.16 + .67 * light), .38 * light)
        break
      }
      case 'pulse': {
        const gain = (s.minimum + (100 - s.minimum) * breath) / 100
        const spread = 1.2 + gain * 2.4
        const flare = bell(max(0, d - w) / spread)
        const bounce = .24 * bell(corner / (spread + w))
        if (d === w) key(.46)
        if (d < w) ink(.6 + .4 * gain, .83 * gain * gain)
        else ink((.72 + bounce) * gain * flare, (.27 + bounce) * gain * flare)
        break
      }
      case 'flow': {
        // Paired travelling waves on vertical rails, not a rotating box.
        // One spatial period spans exactly the cropped height on both sides.
        const angle = tau * (t + y / (2 * r) + (x < 0 ? 0 : .5))
        const crest = .5 + .5 * cos(angle)
        const offset = w - .6 + strength * (1.25 + 1.25 * sin(angle))
        const light = strength * (.2 + .8 * crest)
        if (u === w) key(.73)
        if (u < w) ink(.85, .42 * light)
        ink(.72 * light * bell((u - offset) / 2.4))
        ink(light * bell((u - offset) / .86), .95)
        break
      }
      case 'comet': {
        if (d > w + 5) break
        const length = s.trail / 100
        // Wrap around the middle of the *unlit* arc even at max trail.
        const lag = .5 * length + wrap(t + .046 - squarePosition(x,y) - .5 * length)
        const trail = clamp(1 - lag / length) ** 1.5 * clamp(.5 + lag * 16)
        const head = sweep(lag * 8 * r, 4.9, 3.1)
        if (d < w) ink(.28 + .72 * trail, .24 * trail)
        ink(.62 * trail * bell(d / (w + 1.5)))
        ink(head * bell(d / (w + 2.4)) * 1.32, .93 + .07 * head)
        break
      }
      case 'glint': {
        // One main reflection and its narrow echo cross the diagonal.
        // A second reflection continues along the rim through the wrap.
        const span = 2 * r + 1.65 * s.width
        const z = .5 * (x - y) / span - (t - 4 / count)
        const streak = sweep(wrap(z) * span, .32 * s.width, .31 * span / count)
        const echo = sweep(wrap(z + .62 * s.width / span) * span, .105 * s.width, .31 * span / count)
        const sheen = strength * (streak + .52 * echo)
        const edge = strength * wave(2 * squarePosition(x,y) - t - .17) ** 3
        if (d === w) key(.65)
        if (d < w) ink(.75 + .25 * edge, .15 + .85 * edge)
        ink(.46 * edge * bell(d / (w + 1.6)), .55)
        ink((d < w + 1 ? .91 : .32) * sheen, .96)
        break
      }
      case 'reflection': {
        // Split at the top and meet at the bottom. Crossfade at the seam
        // so reversing the path really does reverse both reflections.
        if (d > w + 4) break
        const path = abs(wrap(squarePosition(x,y) - .125)) * 2
        const light = strength * sweep(wrap(path - t - .08) * 4 * r, 6.8, 1.6)
        if (d === w + 1) key(.72)
        if (d < w) ink(.64, .18)
        ink((.19 + .81 * light) * bell(d / (w + 1.6)), .76 * light)
        ink(light * bell((d - w) / 1.1), .93)
        break
      }
    }
  }

  return render(paint)
}
