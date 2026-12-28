import { origin } from './scene-layout.ts'
import { unzlibSync } from 'fflate'
import gameDetails from '../../assets/theme/game-details.json' with { type: 'json' }
import sprites from '../../assets/theme/window-samples.json' with { type: 'json' }
import sceneContent from '../../assets/theme/scene-content.json' with { type: 'json' }
import baseSamples from '../../assets/theme/samples.json' with { type: 'json' }
import hud from '../../assets/bars/preview.json' with { type: 'json' }
import { strips } from '../bars/profile.ts'
import { demoBars } from '../bars/render.ts'
import { vitalityTiles, demoVitality } from '../bars/vitality-render.ts'
import { materials, stockPixels, type ThemeFile } from '../theme/materials.ts'

const sampleData = { ...baseSamples, ...gameDetails }

export type Texture = (file: ThemeFile, path: string) => HTMLCanvasElement | undefined
export type SlotVisual = {
  icon: HTMLCanvasElement
  overlay?: HTMLCanvasElement | undefined
  burst?: HTMLCanvasElement | undefined
}
export type BarContent = {
  skills: readonly SlotVisual[]
  shots: readonly SlotVisual[]
  cooldownAt: (row: number, index: number) => HTMLCanvasElement | undefined
  counter: (ctx: CanvasRenderingContext2D, x: number, y: number) => void
}
export type ScrollState = { value: number; max: number; step: number }
export type Hit = {
  id: string
  kind: 'move' | 'close' | 'zoomIn' | 'zoomOut' | 'rotate' | 'action' | 'scroll' | 'scrollBar' | 'resize'
  scroll?: ScrollState & { thumb?: number }
  x: number
  y: number
  w: number
  h: number
}
export interface SceneOptions {
  panel?: BarContent
  /** Leave SystemMsgWnd empty when the host typesets a live log at display resolution. */
  emptySystemLog?: boolean
  /** One sheet of adjacent 25px sprites per sample row, in native HUD pixels. */
  effects?: readonly HTMLCanvasElement[]
  frame?: number
  x: number
  y: number
  pressed: boolean
  vertical: boolean
  rows: number
  rotation: number
  zoom: number
  offsets: ReadonlyMap<string, { x: number; y: number }>
  hidden: ReadonlySet<string>
  front: string
  actions?: ReadonlyMap<string, number>
  scrolls?: ReadonlyMap<string, number>
}

type Context = CanvasRenderingContext2D
type Sheet = HTMLCanvasElement
export type Icon = keyof typeof sampleData
type Bounds = Pick<Hit, 'x' | 'y' | 'w' | 'h'>
type Layer = {
  id: string; x: number; y: number; width: number; height: number
  paint: () => void; children: readonly Bounds[]
}
const bank = new Map(materials.map(m => [m.file + ':' + m.path, m]))
const cache = new Map<string, Sheet>()
const raw = (s: string) => unzlibSync(Uint8Array.from(atob(s), c => c.charCodeAt(0)))

// Samples are immutable crops from the client's HUD, item, skill and map atlases.
// Decode on demand: showing seven title thumbnails never allocates the map.
function sample(key: string, width: number, height: number, pixels: () => Uint8Array) {
  let image = cache.get(key)
  if (!image) {
    image = document.createElement('canvas')
    image.width = width
    image.height = height
    const bytes = new Uint8ClampedArray(pixels())
    image.getContext('2d')!.putImageData(new ImageData(bytes, width, height), 0, 0)
    cache.set(key, image)
  }
  return image
}

export function artwork(key: string, src: { width: number; height: number; pixels: string }) {
  return sample(key, src.width, src.height, () => raw(src.pixels))
}
export function icon(name: Icon) {
  const src = sampleData[name]
  return sample(name, src.width, src.height, () => raw(src.pixels))
}
export function sprite(name: keyof typeof sprites) {
  const src = sprites[name]
  return sample('window:' + name, src.width, src.height, () => raw(src.pixels))
}
export function emblem(name: keyof typeof hud, width: number, height: number) {
  return sample(name, width, height, () => raw(hud[name]))
}
const fallback = new Map<string, () => Sheet>()
for (const [id, src] of Object.entries(sceneContent)) {
  fallback.set(id, () => sample(id, src.width, src.height, () => raw(src.pixels)))
}
const gauges = demoBars(null)
const force = demoVitality(null)
for (const part of strips) {
  const { path, offset, length, width, height } = part
  fallback.set(path, () => sample(path, width, height, () => gauges.subarray(offset, offset + length)))
}
for (const { path, side, offset } of vitalityTiles) {
  fallback.set(path, () => sample(path, side, side, () => force.subarray(offset, offset + side * side * 4)))
}

function cuts(origin: number, size: number, leading: number, trailing: number) {
  const end = origin + size
  if (size >= leading + trailing) return [origin, origin + leading, end - trailing, end]
  const center = origin + Math.round(leading * size / (leading + trailing))
  return [origin, center, center, end]
}

// UE's split metadata names the last sampled coordinate, not necessarily
// the edge of the power-of-two allocation. Several buttons use one axis only.
export function slice(ctx: Context, img: Sheet, s: readonly number[], x: number, y: number, w: number, h: number) {
  if (!s.length) { ctx.drawImage(img, x, y, w, h); return }
  const [left, middleX, right, top, middleY, bottom] = s as [number, number, number, number, number, number]
  const flatX = left === middleX, flatY = top === middleY
  const sx = flatX ? [0, right] : [0, left, middleX, right]
  const sy = flatY ? [0, bottom] : [0, top, middleY, bottom]
  // Never overlap the end caps on a narrow control. A negative center
  // would otherwise paint the same semitransparent edge twice.
  const dx = flatX ? [x, x + w] : cuts(x, w, left, right - middleX)
  const dy = flatY ? [y, y + h] : cuts(y, h, top, bottom - middleY)
  for (let i = 0; i + 1 < sx.length; i++) for (let j = 0; j + 1 < sy.length; j++) {
    const sw = sx[i + 1]! - sx[i]!, sh = sy[j + 1]! - sy[j]!
    const dw = dx[i + 1]! - dx[i]!, dh = dy[j + 1]! - dy[j]!
    if (dw > 0 && dh > 0 && sw > 0 && sh > 0) ctx.drawImage(img, sx[i]!, sy[j]!, sw, sh, dx[i]!, dy[j]!, dw, dh)
  }
}

export const white = '#F2EFE6', gold = '#E8C681', grey = '#C5BFB5', cyan = '#82CCEE'
export class ScenePainter {
  readonly ctx: Context
  readonly options: SceneOptions
  readonly hits: Hit[] = []
  private readonly texture: Texture
  private readonly pictures = new Map<string, Sheet | undefined>()
  private readonly layers: Layer[] = []
  private current = ''
  private ox = 0
  private oy = 0
  private active = false
  private hint: (() => void) | undefined
  constructor(ctx: Context, texture: Texture, options: SceneOptions) {
    this.ctx = ctx
    this.texture = texture
    this.options = options
  }
  get(path: string, file: ThemeFile = 'bars') {
    const id = file + ':' + path
    if (!this.pictures.has(id)) {
      let image = this.texture(file, path)
      if (!image) {
        const mat = bank.get(id)
        image = mat ? sample(id, mat.width, mat.height, () => stockPixels(mat)) : (fallback.get(id) ?? fallback.get(path))?.()
      }
      this.pictures.set(id, image)
    }
    return this.pictures.get(id)
  }
  put(path: string, x: number, y: number, file: ThemeFile = 'bars') {
    const image = this.get(path, file)
    if (image) this.ctx.drawImage(image, x, y)
  }
  box(path: string, x: number, y: number, w: number, h: number, file: ThemeFile = 'bars') {
    const image = this.get(path, file)
    if (image) slice(this.ctx, image, bank.get(file + ':' + path)?.split ?? [], x, y, w, h)
  }
  cut(path: string, x: number, y: number, w: number, h: number, file: ThemeFile = 'bars', sx = 0, sy = 0) {
    const image = this.get(path, file)
    if (image) this.ctx.drawImage(image, sx, sy, w, h, x, y, w, h)
  }
  label(s: string, x: number, y: number, color = white, align: CanvasTextAlign = 'left', size = 11, bold = false) {
    const ctx = this.ctx
    ctx.font = (bold ? 'bold ' : '') + size + 'px Tahoma, Arial, sans-serif'
    ctx.textAlign = align
    // Align the glyph run rather than rounding each glyph independently.
    if (align === 'center') {
      x -= Math.round(ctx.measureText(s).width / 2)
      ctx.textAlign = 'left'
    }
    ctx.fillStyle = '#090908'
    ctx.fillText(s, x + 1, y + 1)
    ctx.fillStyle = color
    ctx.fillText(s, x, y)
  }
  layer(id: string, x: number, y: number, width: number, height: number, paint: () => void,
    children: readonly Bounds[] = []) {
    if (this.options.hidden.has(id)) return
    const delta = this.options.offsets.get(id)
    this.layers.push({ id, x: Math.round(x + (delta?.x ?? 0)), y: Math.round(y + (delta?.y ?? 0)), width, height, paint, children })
  }
  draw(overview = false) {
    const ctx = this.ctx
    const { width, height } = ctx.canvas
    for (const layer of this.layers) {
      const [x, y] = origin(layer.id, overview, width, height)
      // Keep at least the handle reachable after dragging or resizing.
      layer.x = Math.min(width - 24, Math.max(24 - layer.width, layer.x + x))
      layer.y = Math.min(height - 26, Math.max(0, layer.y + y))
    }
    ctx.save()
    ctx.textBaseline = 'alphabetic'
    ctx.imageSmoothingEnabled = false
    this.layers.sort((a, b) => Number(a.id === this.options.front) - Number(b.id === this.options.front))
    // Resolve overlap once per pointer change. Controls below another window
    // must not light up, intercept the pointer, or display tooltips.
    const top = this.layers.findLast(l => {
      const { x, y } = this.options
      const u = x - l.x, v = y - l.y
      // Some children (e.g. auto-shots) sit outside the movable rail. They
      // follow its anchor and z-order but the empty space around them doesn't.
      return (u >= 0 && u < l.width && v >= 0 && v < l.height) ||
        l.children.some(c => u >= c.x && u < c.x + c.w && v >= c.y && v < c.y + c.h)
    })
    for (const layer of this.layers) {
      this.current = layer.id
      this.active = top === layer
      this.ox = layer.x
      this.oy = layer.y
      ctx.save()
      ctx.translate(layer.x, layer.y)
      this.hit('action', 0, 0, layer.width, layer.height)
      for (const { x, y, w, h } of layer.children) this.hit('action', x, y, w, h)
      layer.paint()
      ctx.restore()
    }
    this.hint?.()
    ctx.restore()
    return this.hits
  }
  over(x: number, y: number, w: number, h: number) {
    const u = this.options.x - this.ox, v = this.options.y - this.oy
    return this.active && u >= x && v >= y && u < x + w && v < y + h
  }
  hit(kind: Hit['kind'], x: number, y: number, w: number, h: number, action?: string) {
    const id = action ? this.current + ':' + action : this.current
    this.hits.push({ id, kind, x: x + this.ox, y: y + this.oy, w, h })
    return this.over(x, y, w, h)
  }
  // A scroll region participates in wheel routing without consuming clicks on
  // the items inside it. Positions are local to the owning window and tab.
  scrollArea(name: string, x: number, y: number, w: number, h: number, max: number, step: number) {
    const id = this.current + ':' + name
    const value = Math.max(0, Math.min(max, this.options.scrolls?.get(id) ?? 0))
    if (max > 0) this.hits.push({ id, kind: 'scroll', x: this.ox + x, y: this.oy + y, w, h,
      scroll: { value, max, step } })
    return value
  }
  scrollBar(name: string, x: number, y: number, h: number, thumb: number) {
    const id = this.current + ':' + name
    const scroll = this.hits.findLast(hit => hit.id === id && hit.kind === 'scroll')?.scroll
    if (scroll && thumb > 0 && h > thumb + 30) this.hits.push({
      id, kind: 'scrollBar', x: this.ox + x, y: this.oy + y, w: 15, h, scroll: { ...scroll, thumb },
    })
  }
  count(action: string) {
    return this.options.actions?.get(this.current + ':' + action) ?? 0
  }
  chosen(prefix: string, size: number, initial = 0, layer = this.current) {
    const start = layer + ':' + prefix
    let selected = initial
    for (const [key, count] of this.options.actions ?? []) {
      if (key === layer + ':defaults') selected = initial
      if (!key.startsWith(start) || !count) continue
      const value = Number(key.slice(start.length))
      if (Number.isInteger(value) && value >= 0 && value < size) selected = value
    }
    return selected
  }
  tooltip(draw: (x: number, y: number) => void, width: number, height: number) {
    const { x, y } = this.options
    const tx = Math.round(x + width + 15 < this.ctx.canvas.width ? x + 15 : x - width - 12)
    const ty = Math.min(this.ctx.canvas.height - 6 - height, Math.max(6, Math.round(y - 12)))
    this.hint = () => {
      this.box('Windows.Windows_DF_TooltipBG', tx, ty, width, height)
      draw(tx, ty)
    }
  }
  // Scryde Large: the frame occupies [0,38), and the side rails begin
  // at 38. The 64px texture allocation contains 26 transparent rows.
  pane(w: number, h: number, title: string, classic: boolean | 'patch-small' = true, closable = true,
    background: 'normal' | 'darker' | 'opaque' = 'normal') {
    this.hit('move', 0, 0, w, 38)
    const frame = 'Frames.Frame_DF_Hor_Large_'
    const large = classic === false && w >= 272
    if (classic === true) {
      const suffix = { normal: '', darker: '_Darker', opaque: '_Opaque' }[background]
      this.box('Windows.Windows_DF_Large_Bg' + suffix, 0, 38, w, h - 38, background === 'opaque' ? 'vitality' : 'bars')
      const mid = Math.floor(w / 2) - 64
      this.put(frame + 'Left', 0, 0)
      this.put(frame + 'Right', w - 32, 0)
      const tile = this.get(frame + 'Tile')!
      if (mid > 32) this.ctx.drawImage(tile, 0, 0, 4, 38, 32, 0, mid - 32, 38)
      if (mid + 128 < w - 32) this.ctx.drawImage(tile, 0, 0, 4, 38, mid + 128, 0, w - 160 - mid, 38)
      this.put(frame + 'Center', mid, 0)
    } else {
      const top = large ? 48 : 38
      this.box('Windows.Windows_DF_Large_Bg', 0, top, w, h - top, 'vitality')
      const side = Math.floor((w - 128) / 2)
      if (large) {
        this.box('Frames.Frame_Hor_Large_Left', 0, 0, side, 48, 'vitality')
        this.put('Frames.Frame_Hor_Large_Center', side, 0, 'vitality')
        this.box('Frames.Frame_Hor_Large_Right', side + 128, 0, w - side - 128, 48, 'vitality')
      } else {
        this.put('Frames.Frame_Hor_Left', 0, 0, 'vitality')
        this.box('Frames.Frame_Hor_Center', 32, 0, w - 64, 64, 'vitality')
        this.put('Frames.Frame_Hor_Right', w - 32, 0, 'vitality')
      }
    }
    this.label(title, Math.floor(w / 2), large ? 34 : 29, '#E2E3E4', 'center')
    if (closable) {
      const bx = w - (large ? 34 : 33), by = large ? 11 : 10
      const hover = this.hit('close', bx + 5, by + 5, 22, 21)
      const state = hover ? this.options.pressed ? '_down' : '_over' : ''
      this.put('Frames.Frame_CloseBtn' + (large ? '_Large' : '') + state, bx, by, 'vitality')
    }
  }
  inset(x: number, y: number, w: number, h: number, depth = '1st') {
    this.box('GroupBox.GroupBox_DF_' + depth, x, y, w, h, 'vitality')
  }
  button(title: string, x: number, y: number, w: number, action?: string, state?: 'normal' | 'over' | 'down' | 'disable', classic = false) {
    const height = classic ? 27 : 26
    const hover = state !== 'disable' && this.hit('action', x, y, w, height, action)
    const now = state ?? (hover ? this.options.pressed ? 'down' : 'over' : 'normal')
    const suffix = classic ? { normal: '', over: '_Over', down: '_Click', disable: '_Disable' }[now] :
      now === 'normal' ? '' : '_' + now
    this.box('Button.Button_DF' + suffix, x, y, w, height, classic ? 'bars' : 'vitality')
    this.label(title, x + Math.floor(w / 2), y + (now === 'down' ? 18 : 17),
      now === 'disable' ? '#857F76' : now === 'over' ? '#FFDD83' : white, 'center')
  }
  tabs(names: readonly string[], x: number, y: number, w: number) {
    const selected = this.chosen('tab', names.length)
    for (let i = 0; i < names.length; i++) {
      const left = Math.round(i * w / names.length), width = Math.round((i + 1) * w / names.length) - left
      const hit = this.hit('action', x + left, y, width, 23, 'tab' + i)
      const suffix = i === selected ? 'Selected' : 'Unselected' + (hit ? '_Over' : '')
      this.box('tab.Tab_DF_Tab_' + suffix, x + left, y, width, 23)
      this.label(names[i]!, x + left + Math.floor(width / 2), y + 15, i === selected ? white : '#D9D4C9', 'center')
    }
    return selected
  }
  slot(x: number, y: number, name: Icon | undefined, quantity?: string) {
    if (name) this.ctx.drawImage(icon(name), x + 2, y + 2)
    const hover = this.over(x, y, 36, 36)
    const state = hover ? this.options.pressed ? '_Down' : '_Over' : ''
    this.cut('ItemWindow.ItemWindow_DF_Frame' + state, x + 1, y + 1, 34, 34)
    if (quantity) this.label(quantity, x + 33, y + 32, white, 'right', 10)
    return hover
  }
}
