import { unzlibSync } from 'fflate'
import effects from '../../assets/marker/context.json' with { type: 'json' }
import { markerSide, pixelBytes } from '../../src/marker/profile.ts'
import { markerParts, type MarkerSettings } from '../../src/marker/settings.ts'
import { paintMarker } from '../../src/marker/render.ts'

type Sheet = HTMLCanvasElement
export type MarkerLayers = Record<typeof markerParts[number], Sheet>
const small = 128

function layer(bytes: Uint8Array, side: number) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = side
  tile.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(bytes), side, side), 0, 0)
  return tile
}

export function markerLayers(bytes: Uint8Array) {
  if (bytes.length !== pixelBytes) throw Error('Invalid marker image')
  const result = {} as MarkerLayers
  let offset = 0
  for (const key of markerParts) {
    const size = markerSide(key)
    const end = offset + size * size * 4
    result[key] = layer(bytes.subarray(offset, end), size)
    offset = end
  }
  return result
}

// During continuous edits use the same procedural artwork at lower resolution.
// The final view always comes back from the worker decoded from BC1 blocks.
export function makeDraft(stock: MarkerLayers) {
  const source = {} as Record<typeof markerParts[number], Uint8Array>
  const scratch = document.createElement('canvas')
  scratch.width = scratch.height = small
  const ctx = scratch.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  for (const key of markerParts) {
    ctx.drawImage(stock[key], 0, 0, small, small)
    source[key] = new Uint8Array(ctx.getImageData(0, 0, small, small).data.buffer)
  }
  return (settings: MarkerSettings) => {
    const layers = {} as MarkerLayers
    for (const key of markerParts) layers[key] = layer(paintMarker(key, settings, small, source[key]), small)
    return layers
  }
}

// GamekitEffect.e_u093_a SpriteEmitter size keys. A screen-space illustration,
// not a simulation of world-space particles, terrain or the camera.
const waveKeys = [[0, .8], [.11, 1.5], [.2, 1.9], [.41, 2.2], [1, 2.5]] as const
function waveSize(time: number) {
  for (let i = 1; i < waveKeys.length; i++) {
    const [t, s] = waveKeys[i]!, [prev, size] = waveKeys[i - 1]!
    if (time <= t) return size + (s - size) * (time - prev) / (t - prev)
  }
  return 2.5
}


function contextSprite(name: keyof typeof effects, tint = [1, 1, 1]) {
  const { pixels, width, height } = effects[name]
  if (width !== height) throw Error('Expected square effect tile')
  const rgba = unzlibSync(Uint8Array.from(atob(pixels), c => c.charCodeAt(0)))
  for (let i = 0; i < rgba.length; i += 4) {
    for (let c = 0; c < 3; c++) rgba[i + c] = Math.round(rgba[i + c]! * tint[c]!)
  }
  return layer(rgba, width)
}

// These are references used by the stock emitter, not extra replacement
// targets. In particular hiding the four editable plates cannot hide Xtal.
const crystal = contextSprite('crystal'), base = contextSprite('base', [.3, .4, 1])
const spot = contextSprite('spot'), halo = contextSprite('halo')
const shadow = contextSprite('crystal')
const sc = shadow.getContext('2d')!
const alpha = sc.getImageData(0, 0, shadow.width, shadow.height)
for (let i = 0; i < alpha.data.length; i += 4) {
  alpha.data[i + 3] = alpha.data[i + 2]!
  alpha.data[i] = alpha.data[i+1] = alpha.data[i+2] = 0
}
sc.putImageData(alpha, 0, 0)

export function drawMarker(canvas: Sheet, layers: MarkerLayers, seconds: number, floor?: HTMLImageElement, top = false,
    x = .5, y = .5) {
  const ctx = canvas.getContext('2d')!, { width: w, height: h } = canvas
  ctx.clearRect(0, 0, w, h)
  if (floor) {
    const factor = Math.max(w / floor.width, h / floor.height)
    const sw = w / factor, sh = h / factor
    ctx.drawImage(floor, (floor.width - sw) / 2, (floor.height - sh) / 2, sw, sh, 0, 0, w, h)
  }
  // 10.5 is the half-width of the sprite, not the radius of its artwork.
  // GamekitEffect.e_u093_a: Ring, Lock, Core and Wave at Z=13 face the
  // camera; only the second Wave (Z=2) and the base (Z=1) lie on the floor.
  const projected = !!floor && !top
  const size = !floor ? .99 * Math.min(w, h) : top ? h * 1.01 : h * .69 * (1 + (y - .5) * .35)
  const tilt = .55
  const rise = projected ? size * (13 - 1) / 21 * Math.sqrt(1 - tilt * tilt) : 0
  const t = seconds % 1, beat = seconds * 2 % 1
  const scale = 1 - .05 * (beat < .3 ? beat / .3 : (1 - beat) / .7)
  const ripple = waveSize(t)
  const power = Math.max(0, Math.min(1, t / .045, (.55 - t) / .44))
  ctx.save()
  ctx.translate(w * x, h * y - rise * .28)
  ctx.imageSmoothingQuality = 'high'
  // Screen blending on an opaque background keeps the lighter ornament
  // legible where several emissive sprites overlap. Icons are composited
  // on black and screened against the card, never flattened to a square.
  if (!floor) {
    ctx.fillStyle = '#000'
    ctx.fillRect(-w / 2, -h / 2, w, h)
  }
  ctx.globalCompositeOperation = 'screen'
  function light(image: Sheet, ratio: number, opacity: number, aspect = 1) {
    if (opacity <= 0) return
    const edge = size * ratio
    ctx.globalAlpha = Math.min(1, opacity)
    ctx.drawImage(image, -edge / 2, -edge * aspect / 2, edge, edge * aspect)
  }
  if (projected) {
    const groundT = t / .8
    ctx.save()
    ctx.translate(0, rise)
    ctx.scale(1, tilt)
    light(base, 7 / 10.5 * (1 - .1 * Math.sin(t * Math.PI)), .60)
    if (groundT < .55) {
      const gain = Math.min(1, groundT / .04, (.55 - groundT) / .4)
      light(layers.glow, 7 / 10.5 * waveSize(groundT), gain * .74)
    }
    ctx.restore()
    ctx.save()
    ctx.translate(0, rise * 11 / 12)
    if (t < .5) light(spot, 5 / 10.5 * Math.min(1, (.5 - t) / .31), Math.min(t / .025, 1, (.5 - t) / .44))
    ctx.restore()
    const pulse = 1 + .1 * Math.min(t / .14, (1 - t) / .86)
    ctx.globalCompositeOperation = 'source-over'
    light(shadow, 5.4 / 10.5 * pulse, .2, 8 / 5.4)
    ctx.globalCompositeOperation = 'screen'
    light(crystal, 4.5 / 10.5 * pulse, .4, 6.5 / 4.5)
    if (t < .27) light(halo, 5.6 / 10.5, .48 * Math.min(1, t / .03, (.27 - t) / .22))
  }
  light(layers.flash, .6 * scale, floor ? .6 : .88)
  if (floor) {
    light(layers.glow, 7.7 / 10.5 * ripple, .80 * power)
    if (t < .3) light(layers.glow, 1, .6 * Math.min(1, t / .035, (.30 - t) / .24))
  } else light(layers.glow, 1, .35)
  light(layers.arrows, 1, floor ? .68 : 1)
  ctx.rotate(seconds * .02 * 2 * Math.PI)
  light(layers.ring, 1, floor ? .74 : 1)
  ctx.restore()
}
