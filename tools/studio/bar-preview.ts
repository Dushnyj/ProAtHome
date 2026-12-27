import { unzlibSync } from 'fflate'
import art from '../../assets/bars/preview.json' with { type: 'json' }
import { demoBars } from '../../src/bars/render.ts'
import { vitalityTiles } from '../../src/bars/vitality-render.ts'
import { heights, strips } from '../../src/bars/profile.ts'
import type { Group, Stat } from '../../src/bars/settings.ts'
import type { BarSkin, BarView } from './bar-skin.ts'
import { tr } from './i18n.ts'

const raw = (key: keyof typeof art) => unzlibSync(Uint8Array.from(atob(art[key]), c => c.charCodeAt(0)))
export const demoView: BarView = {
  fill: demoBars(null),
  skin: {
    tracks: raw('tracks'), numbers: raw('numbers'), window: raw('window'),
    top: raw('top'), tile: raw('tile'), bottom: raw('bottom'), close: raw('close'),
    vertical: raw('vertical'), horizontal: raw('horizontal'),
  },
}
const sizes = { player: [186, 84], target: [240, 58], pet: [186, 56], party: [240, 67], compact: [240, 49] } as const
type Example = keyof typeof sizes
type Context = CanvasRenderingContext2D
const examples = Object.keys(sizes) as Example[]
const title = (k: Example) => ({
  player: tr('Персонаж', 'Character'), target: tr('Цель', 'Target'),
  pet: tr('Питомец', 'Pet'), party: tr('Группа', 'Party'),
  compact: tr('Компактная группа', 'Compact party'),
})[k]

export function comparison(source: string, result: string) {
  function sample(name: Example, before: boolean) {
    const image = `<canvas width="${sizes[name][0]}" height="${sizes[name][1]}" ${before ? 'data-before' : 'data-window'}="${name}"
      aria-label="${title(name)} · ${before ? source : result}"></canvas>`
    if (name !== 'target') return image
    const hint = tr('Клан и альянс цели', 'Target clan and alliance')
    return `<button type="button" data-details="${before ? 'before' : 'after'}" aria-expanded="false"
      aria-label="${hint} · ${before ? source : result}" title="${hint}">${image}</button>`
  }
  return `<section class="pane bars-preview" data-bars-preview data-side="after">
    <div class="preview-head"><h2>${tr('Предпросмотр', 'Preview')}</h2>
      <label>${tr('Виталити', 'Vitality')}<select data-vitality-level aria-label="${tr('Уровень виталити в примере', 'Preview vitality level')}">
        ${[4, 3, 2, 1, 0].map(n => `<option value="${n}">${n}</option>`).join('')}
      </select></label>
      <label><input type="checkbox" data-show-values checked>${tr('Цифры', 'Numbers')}</label></div>
    <div class="bars-sides"><button data-side="before" aria-pressed="false">${source}</button>
      <button data-side="after" aria-pressed="true">${result}</button></div>
    <div class="picture">
      <div class="bars-caption"><span>${source}</span><span>${result}</span></div>
      ${examples.map(k => `<div class="bars-example"><h3>${title(k)}</h3>
        ${sample(k, true)}${sample(k, false)}</div>`).join('')}
    </div>
  </section>`
}

function sprite(w: number, h: number, bytes?: Uint8Array) {
  const tile = document.createElement('canvas')
  tile.width = w
  tile.height = h
  if (bytes) tile.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(bytes), w, h), 0, 0)
  return tile
}

const face = sprite(64, 64, raw('portrait')), badge = sprite(64, 64, raw('badge'))
const role = sprite(16, 32, raw('party')), level = sprite(32, 32, raw('level'))
const handle = sprite(16, 16, raw('handle')), premium = sprite(16, 16, raw('premium'))
const expand = sprite(16, 16, raw('expand')), collapse = sprite(16, 16, raw('collapse'))
const flag = sprite(32, 32, raw('flag'))
const glyphs = '0123456789HMP/%,C:Exp'

// Store all slices as native 4 px columns, without scaling the atlas itself.
function atlas() {
  const sheet = sprite(strips.length * 4, 16)
  const ctx = sheet.getContext('2d')!
  const starts = new Map<string, number>()
  for (const [i, t] of strips.entries()) if (t.part === 'left') starts.set(t.group + t.stat, i * 4)
  return {
    load(data: Uint8Array) {
      for (const [i, t] of strips.entries()) {
        const pixels = new Uint8ClampedArray(data.buffer as ArrayBuffer, data.byteOffset + t.offset, t.length)
        ctx.putImageData(new ImageData(pixels, 4, t.height), i * 4, 0)
      }
    },
    draw(dst: Context, group: Group, stat: Stat, x: number, y: number, length: number) {
      const start = starts.get(group + stat)!, h = heights[group]
      dst.drawImage(sheet, start, 0, 4, h, x, y, 4, h)
      dst.drawImage(sheet, start + 4, 0, 4, h, x + 4, y, length - 8, h)
      dst.drawImage(sheet, start + 8, 0, 4, h, x + length - 4, y, 4, h)
    },
  }
}

function text(ctx: Context, value: string, x: number, y: number, color = '#f1efeb') {
  ctx.font = '11px Tahoma, sans-serif'
  ctx.fillStyle = '#090909'
  ctx.fillText(value, x + 1, y + 1)
  ctx.fillStyle = color
  ctx.fillText(value, x, y)
}

// The client renders the vertical rail, stretchable pane and drag handle separately.
function windowPainter(skin: BarSkin) {
  const part = (key: keyof BarSkin, w: number, h: number) =>
    sprite(w, h, skin[key].length ? skin[key] : demoView.skin[key])
  const pane = part('window', 32, 16), close = part('close', 16, 16)
  const top = part('top', 16, 8), tile = part('tile', 16, 8), bottom = part('bottom', 16, 8)
  const divider = part('vertical', 4, 16), rule = part('horizontal', 16, 4)
  return {
    frame(ctx: Context) {
      const { width, height } = ctx.canvas
      ctx.clearRect(0, 0, width, height)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(top, 0, 0)
      ctx.drawImage(tile, 0, 8, 16, height - 16)
      ctx.drawImage(bottom, 0, height - 8)
      const cols = [0, 8, 27, 32], rows = [0, 4, 12, 16]
      const x = [16, 24, width - 11, width - 6], y = [1, 5, height - 5, height - 1]
      // Give translucent game panels a neutral background, not the editor's dot grid.
      ctx.fillStyle = '#696763'
      ctx.fillRect(16, 3, width - 23, height - 6)
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        ctx.drawImage(pane, cols[i]!, rows[j]!, cols[i + 1]! - cols[i]!, rows[j + 1]! - rows[j]!,
          x[i]!, y[j]!, x[i + 1]! - x[i]!, y[j + 1]! - y[j]!)
      }
      ctx.drawImage(handle, width - 9, 7)
    },
    target(ctx: Context, expanded: boolean) {
      ctx.drawImage(expanded ? collapse : expand, 2, 4)
      ctx.drawImage(badge, 0, 0, 46, 46, 19, 6, 46, 46)
      ctx.drawImage(face, 0, 0, 38, 38, 23, 10, 38, 38)
      ctx.drawImage(divider, 68, 4, 4, ctx.canvas.height - 8)
      ctx.drawImage(close, 216, 4)
      ctx.textAlign = 'center'
      text(ctx, tr('Снежок', 'Snowball'), 151, 17)
      ctx.textAlign = 'left'
      if (!expanded) return
      ctx.drawImage(flag, 0, 0, 32, 20, 26, 60, 32, 20)
      ctx.drawImage(rule, 73, 50, 156, 4)
      text(ctx, tr('Клан', 'Clan'), 75, 67, '#ccc6bd')
      text(ctx, ':', 108, 67)
      ctx.drawImage(role, 0, 0, 16, 16, 114, 55, 16, 12)
      text(ctx, 'Luna', 132, 67, '#38c4ff')
      text(ctx, tr('Алли', 'Ally'), 75, 82, '#ccc6bd')
      text(ctx, ':', 108, 82)
      text(ctx, tr('Нет', 'None'), 115, 82)
    },
  }
}

// patch.utx: three 4 x 4 slices, five independent level markers, three empty tracks.
function vitalityPainter() {
  const sheet = sprite(16, 16 * vitalityTiles.length)
  const brush = sheet.getContext('2d')!
  return (ctx: Context, frame: Uint8Array, level: number) => {
    for (const [i, t] of vitalityTiles.entries()) {
      if (t.side === 16 && i !== level + 3) continue
      const pixels = new Uint8ClampedArray(frame.buffer as ArrayBuffer, frame.byteOffset + t.offset, t.side * t.side * 4)
      brush.putImageData(new ImageData(pixels, t.side, t.side), 0, i * 16)
    }
    const bar = (first: number) => {
      ctx.drawImage(sheet, 0, first * 16, 4, 4, 30, 75, 4, 4)
      ctx.drawImage(sheet, 0, (first + 1) * 16, 4, 4, 34, 75, 137, 4)
      ctx.drawImage(sheet, 0, (first + 2) * 16, 4, 4, 171, 75, 4, 4)
    }
    ctx.drawImage(sheet, 0, (3 + level) * 16, 9, 15, 20, 64, 9, 15)
    bar(8)
    if (level > 0) bar(0)
  }
}

interface PreviewOptions { numbers: boolean; level: number; expanded: boolean }
export function previewPainter(root: HTMLElement, skin: BarSkin, before: boolean) {
  const tracks = atlas(), fills = atlas()
  tracks.load(skin.tracks.length ? skin.tracks : demoView.skin.tracks)
  const numbers = sprite(256, 16, skin.numbers.length ? skin.numbers : demoView.skin.numbers)
  const hud = windowPainter(skin), vitality = vitalityPainter()
  const canvases = examples.map(name => {
    const canvas = root.querySelector<HTMLCanvasElement>(`[data-${before ? 'before' : 'window'}="${name}"]`)!
    return { name, ctx: canvas.getContext('2d')! }
  })
  return (pixels: Uint8Array, life: Uint8Array, options: PreviewOptions) => {
    fills.load(pixels)
    for (const { name, ctx } of canvases) {
      if (name === 'target') {
        const height = options.expanded ? 92 : sizes.target[1]
        if (ctx.canvas.height !== height) ctx.canvas.height = height
      }
      hud.frame(ctx)
      // Use the native 8-pixel digit cells. The slash is anchored at the
      // center of the gauge, not at the middle of a variable length string.
      const digits = (s: string, x: number, y: number) => {
        for (const c of s) {
          ctx.drawImage(numbers, glyphs.indexOf(c) * 8, 0, 8, 13, x, y, 8, 13)
          x += 8
        }
      }
      const line = (group: Group, stat: Stat, x: number, y: number, length: number, value: number, max: number) => {
        tracks.draw(ctx, group, stat, x, y, length)
        fills.draw(ctx, group, stat, x, y, Math.max(8, Math.round(length * value / max)))
        if (group !== 'main' || !options.numbers) return
        const pct = stat === 'exp' || name === 'target'
        const label = pct ? (100 * value / max).toFixed(2).replace('.', ',') + '%' : value + '/' + max
        const start = pct ? (length - label.length * 8) / 2 : (length - 8) / 2 - label.indexOf('/') * 8
        digits(label, x + Math.floor(start), y)
      }
      switch (name) {
        case 'player':
          ctx.drawImage(level, 20, 4)
          digits('85', 23, 7)
          text(ctx, 'MoonCat', 46, 17)
          ctx.drawImage(premium, 155, 6)
          line('main', 'cp', 20, 25, 155, 678, 3549)
          line('main', 'hp', 20, 38, 155, 10207, 12351)
          line('main', 'mp', 20, 51, 155, 5019, 5053)
          line('main', 'exp', 30, 64, 145, 100, 100)
          vitality(ctx, life, options.level)
          break
        case 'target':
          hud.target(ctx, options.expanded)
          line('main', 'cp', 73, 23, 157, 100, 100)
          line('main', 'hp', 73, 36, 157, 100, 100)
          break
        case 'pet':
          ctx.drawImage(level, 20, 4)
          digits('80', 23, 7)
          text(ctx, tr('Великий волк', 'Great Wolf'), 46, 17)
          line('main', 'hp', 20, 24, 155, 3540, 4320)
          line('main', 'mp', 20, 37, 155, 918, 1450)
          break
        case 'party':
        case 'compact': {
          const compact = name === 'compact', first = compact ? 8 : 24, step = compact ? 5 : 8
          ctx.drawImage(role, 0, 0, 16, 16, 20, 6, 16, 16)
          text(ctx, 'Selene', 41, 18)
          const x = compact ? 88 : 20
          line(name, 'cp', x, first, 230 - x, 52, 100)
          line(name, 'hp', x, first + step, 230 - x, 81, 100)
          line(name, 'mp', x, first + step * 2, 230 - x, 64, 100)
          const bottom = sizes[name][1] - 15
          text(ctx, tr('Питомец', 'Pet'), 26, bottom + 8)
          line('pet', 'hp', 88, bottom, 142, 92, 100)
          line('pet', 'mp', 88, bottom + 4, 142, 47, 100)
          break
        }
      }
    }
  }
}
