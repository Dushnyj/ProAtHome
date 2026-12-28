import type { ScenePainter as Painter } from './scene-draw.ts'
import { gridPanels, slotStep } from './window-geometry.ts'

export function state(p: Painter, x: number, y: number, w: number, h: number, action?: string) {
  return p.hit('action', x, y, w, h, action) ? p.options.pressed ? 2 : 1 : 0
}

export function scroll(p: Painter, x: number, y: number, h: number, thumb = 0, position: number | boolean = false) {
  // The client's arrows match patch.ShortcutWnd, not CH3's square
  // ScrollBarUpBtn/DownBtn. The thumb itself is CH3 SliderBarTop/Center/Bottom.
  for (const dir of ['Up', 'Down']) {
    const top = dir === 'Up' ? y : y + h - 15
    const suffix = ['', '_over', '_down'][state(p, x, top, 15, 15)]
    p.cut('ShortcutWnd.' + dir + suffix, x, top, 15, 15, 'vitality')
  }
  if (thumb) sliderThumb(p, x, y + 15 + Math.round((h - 30 - thumb) * Number(position)), thumb)
}

export function sliderThumb(p: Painter, x: number, top: number, thumb: number) {
  const s = state(p, x, top, 15, thumb)
  const thumbPart = (name: string) => {
    const path = 'SCROLLBAR.SliderBar' + name
    return s === 1 ? 'SCROLLBAR.sliderbar' + name.toLowerCase() + '_over' : path + (s === 2 ? 'On' : '')
  }
  p.cut(thumbPart('Top'), x, top, 15, 8, 'chat')
  if (thumb > 16) {
    const center = p.get(thumbPart('Center'), 'chat')!
    p.ctx.drawImage(center, 0, 0, 15, 8, x, top + 8, 15, thumb - 16)
  }
  p.cut(thumbPart('Bottom'), x, top + thumb - 8, 15, 8, 'chat')
}

// The line sits at scanline 22 of a 4×32 texture. horizontal-only scaling
// is essential here: scaling to the widget height moves it into the log.
export function tabLine(p: Painter, x: number, y: number, w: number) {
  const img = p.get('tab.Tab_DF_Bg_line')
  if (img) p.ctx.drawImage(img, 0, 0, 4, 23, x, y, w, 23)
}

export function grid(p: Painter, x: number, y: number, columns: number, rows: number) {
  // L2UI_CT1.ItemWindow_DF_SlotBox_2x2: 252 usable px then the next
  // Texture starts again at U=0. Scaling the whole sheet distorts the grid.
  for (const { offset, width } of gridPanels(columns)) {
    p.cut('ItemWindow.ItemWindow_DF_Slotbox_2x2', x + offset, y, width, rows * slotStep)
  }
}
