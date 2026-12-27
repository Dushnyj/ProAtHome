import { bell, clamp, slotPainter, squarePosition, sweep, tau, wave, wrap } from './light.ts'
import type { PersistentDesign, PersistentSettings } from './persistent.ts'
import { highlightProfile } from './profile.ts'

// AutoShotItemWnd is a 26px crop with a 99+ counter over the bottom half.
// Keep the v12 control shapes, but use the top and the shoulders of the
// smaller slot for cues that would otherwise be hidden under the digits.
export function shotDefaults(design: PersistentDesign): PersistentSettings {
  const edge = { opacity: 100, thickness: 1, inset: 0, shade: 0, keyline: '#15151D' }
  switch (design) {
    case 'outline': return { ...edge, design, color: '#ECB74B', accent: '#FFFCDE', keyline: '#351C08', opacity: 92 }
    case 'corners': return { ...edge, design, color: '#29D3AE', accent: '#DCFFEB', thickness: 2, length: 8 }
    case 'bevel': return { ...edge, design, color: '#BE7135', accent: '#FFF1B6', keyline: '#39200F', shade: 4 }
    case 'shade': return { ...edge, design, color: '#AB6AF0', accent: '#F6DBFF', shade: 12 }
    case 'underline': return { ...edge, design, color: '#FF941F', accent: '#FFF5A7', thickness: 2 }
    case 'pulse': return { ...edge, design, color: '#F73831', accent: '#FFD699', minimum: 39, shade: 3 }
    case 'flow': return { ...edge, design, color: '#2350BC', accent: '#A0FFFF', strength: 100, reverse: false }
    case 'comet': return { ...edge, design, color: '#FF6C1D', accent: '#FFF8C6', trail: 46, reverse: false }
    case 'glint': return { ...edge, design, color: '#89B6ED', accent: '#FBFFFF',
      width: 9, strength: 94, shade: 3, reverse: false }
    case 'reflection': return { ...edge, design, color: '#5DCE81', accent: '#E8FFB6',
      strength: 100, reverse: false, shade: 3 }
  }
}

const { visible, count } = highlightProfile.shot
const { abs, max, min, sin } = Math

// Called by renderPersistent after validating the native frame and style.
// Keep the opaque part of the trim aligned to whole texels. The four-bit
// alpha in DXT3 can carry a soft, wide moving light but not hairline noise.
export function drawShot(s: PersistentSettings, frame: number) {
  const { ink, key, render } = slotPainter(s, visible)
  const r = visible / 2 - s.inset, w = s.thickness
  const t = ('reverse' in s && s.reverse ? (count - frame) % count : frame) / count
  const strength = 'strength' in s ? s.strength / 100 : 1
  const breath = wave(t - .36)
  const rock = sin(tau * (t - .19))
  return render((x, y) => {
    const h = r - .5 - abs(x), v = r - .5 - abs(y)
    const depth = min(h, v), corner = max(h, v)
    const bottom = r - .5 - y, top = r - .5 + y
    switch (s.design) {
      case 'outline': {
        // Paired reflections, with a quiet length of plain gold in between.
        if (depth > w) break
        const arc = wrap(2 * squarePosition(x,y) - t - .71)
        const light = clamp(1.2 * sweep(arc * 4 * r, 5.3, 1.4) - .03)
        if (depth < w) ink(1, light)
        else if (s.keyline) {
          key(.63)
          ink(.71 * light, .43)
        }
        break
      }
      case 'corners': {
        // Four chamfered brackets light up successively. Changing the arm
        // length never shifts their anchor or thickens the inside corner.
        if (corner > s.length || depth > w) break
        const quadrant = y < 0 ? x < 0 ? 0 : 1 : x < 0 ? 3 : 2
        const heat = wave(t - quadrant / 4 - .11)
        const tip = clamp(s.length - corner - (1 - heat) * s.length * .27)
        if (depth === w || h + v < w - 1) key(.33 * tip)
        else {
          const width = w - (w - 1) * (corner / s.length) ** 2
          ink((.68 + .25 * heat) * tip * clamp(width - depth), .12 + .85 * heat * bell(corner / s.length))
        }
        break
      }
      case 'bevel': {
        if (depth > w + 1) break
        const raised = h < v ? x > 0 : y < 0
        const seam = h === v
        const gleam = sweep(x + .52 * y - 1.32 * r * rock, 5, 1.8)
        if (depth === 0) {
          key(.85)
          ink(seam ? .91 : (raised ? .45 : .18) + .43 * gleam, seam ? .88 : .21 * gleam)
        } else if (depth <= w) {
          ink(.88, seam ? .24 : (raised ? .48 : .06) + .74 * gleam)
        } else key(.23)
        break
      }
      case 'shade': {
        // A shield-shaped wash just below the top edge. The bowed highlight
        // rolls down the shoulders and fades before reaching the count.
        const u = (t + .14) % 1
        const ridge = top - w - .028 * x * x - 5.2 * u
        const sheen = (1 - wave(u)) * bell(ridge / 1.35)
        if (depth === w) key(.51)
        if (depth < w) ink(.53 + .34 * bell(top / 9), .1 + .74 * sheen)
        else ink((.08 + .12 * breath) * bell((top - w) / 4) * (1 - sheen))
        ink((depth <= w ? .55 : .25) * sheen, .96)
        break
      }
      case 'underline': {
        // A double-ended charge running in from the two feet of the slot.
        const height = clamp(1 - max(0, bottom - w + 1) / 5)
        if (!height) break
        const light = sweep(abs(x) - (.5 + .47 * rock) * r, 3.6, 1.15)
        if (depth < w) ink(.93 * height, .07 + .24 * (bottom === 0 ? 1 : 0) + .8 * light)
        else if (depth === w) {
          key(.21 * height)
          ink(.15 * light)
        }
        break
      }
      case 'pulse': {
        const gain = (s.minimum + (100 - s.minimum) * breath) / 100
        if (depth < w) ink(.5 + .42 * gain, .83 * gain * gain)
        else if (depth === w) {
          key(.48)
          ink(.76 * gain, .36 * gain * gain)
        } else ink(.32 * gain * bell((depth - w) / (1 + 1.63 * gain)))
        break
      }
      case 'flow': {
        if (depth > w + 1) break
        const phase = squarePosition(x, y) - t - .11
        const light = strength * wave(phase)
        if (depth < w) ink(.9, light)
        else if (depth === w) {
          key(.44)
          ink(.63 * light, .59 * light)
        } else ink(.25 * light)
        break
      }
      case 'comet': {
        if (depth > w + 2) break
        const length = s.trail / 100
        const lag = .5 * length + wrap(t + .13 - squarePosition(x, y) - .5 * length)
        const trail = clamp(1 - lag / length) ** 1.5 * clamp(.5 + lag * 17)
        const head = sweep(lag * 8 * r, 4.5, 2.45)
        if (depth < w) ink(.31 + .61 * max(trail, head), head)
        else if (depth === w) ink(.34 * trail + .76 * head, .95 * head)
        else ink(.32 * head * bell((depth - w - 1) / 1.4), .71 * head)
        break
      }
      case 'glint': {
        // Native ShotToggleEffect crosses the middle later than ToggleEffect.
        // Offset the narrow reflection behind the main light. Wrap each
        // streak separately so that even an 18px band never cuts at a seam.
        const span = 2 * r + 1.65 * s.width
        const z = .5 * (x - y) / span - (t - 7 / count)
        const main = sweep(wrap(z) * span, .31 * s.width, .3 * span / count)
        const echo = sweep(wrap(z + .59 * s.width / span) * span, .12 * s.width, .3 * span / count)
        const light = strength * (main + .48 * echo)
        const rim = strength * wave(2 * squarePosition(x,y) - t) ** 3
        if (depth === 0) {
          key(.6)
          ink(.3 + .58 * rim, .72 * rim)
        } else if (depth <= w) ink(.72, .18 + .7 * rim)
        ink((depth <= w ? .9 : .29) * light, 1)
        break
      }
      case 'reflection': {
        // Mirrored highlights on two open side rails; a run in the opposite
        // direction changes the apparent travel, not just the starting pose.
        if (h > w + 1) break
        const u = wrap(y / (2 * r) + .5 - t - .1)
        const light = strength * sweep(u * 2 * r, 4.4, .72)
        const lip = bell(v / 3)
        if (h < w) ink(.75 + .18 * light, .07 + .86 * light)
        else if (h === w) {
          key(.45)
          ink(.29 * lip + .69 * light, .76 * light)
        } else ink(.26 * light * lip)
        break
      }
    }
  })
}
