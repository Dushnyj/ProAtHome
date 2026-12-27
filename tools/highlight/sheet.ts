import type { Sheet, Art } from './samples.ts'

// Runs in an offline canvas, without mounting or modifying the studio. The
// overlay is composited at 1× first, then magnified by an integer factor.
export function renderSheet({ sheet, art }: { sheet: Sheet; art: Art }) {
  function surface(w: number, h: number) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    return ctx
  }
  function bitmap(src: Art['frame']) {
    const ctx = surface(src.width, src.height)
    ctx.putImageData(new ImageData(Uint8ClampedArray.from(atob(src.bytes), c => c.charCodeAt(0)), src.width, src.height), 0, 0)
    return ctx.canvas
  }
  const skills = sheet.id === 'skills', flash = sheet.id === 'flash'
  const icons = (skills ? art.skills : art.shots).map(bitmap)
  const frame = bitmap(art.frame), panel = bitmap(art.panel)
  const nine = bitmap(art.nine), plus = bitmap(art.plus)
  const size = skills ? 32 : 26
  const factor = skills ? 4 : flash ? 3 : 5
  // The full 64² burst at 3× must clear the 64px native row, including
  // the spread outside the slot. Neither sample may cover the other.
  const cellW = flash ? 285 : 190, cellH = flash ? 308 : 230
  const cols = flash ? 4 : 6
  const full = surface(cols * cellW + 48, 96 + cellH * 2 + 54)
  const miniW = flash ? 220 : 156
  // Only authored motion in the compact sheet. Stock, disabled and 1:1
  // comparisons remain on the full-size sheet.
  const strip = sheet.entries.flatMap((entry, i) => entry.motion ? [i] : [])
  const miniCols = flash ? 3 : 5, miniH = flash ? 232 : 180
  const mini = surface(miniCols * miniW + 20, miniH * Math.ceil(strip.length / miniCols))
  const heroSide = sheet.id === 'shots' ? size + 2 : sheet.side
  const hero = surface(heroSide, heroSide), native = surface(flash ? 128 : 150, flash ? 64 : 38)
  const sources = sheet.entries.map(entry => entry.frames.map(bitmap))
  const gold = sheet.gold?.map(bitmap)

  type Context = CanvasRenderingContext2D
  function rule(g: Context, x: number, y: number, w: number, h = 1) {
    g.fillStyle = '#303342'
    g.fillRect(x, y, w, h)
  }
  function text(g: Context, s: string, x: number, y: number, px: number, ink = '#F1F1FA',
      align: CanvasTextAlign = 'left', weight = 500) {
    g.font = weight + ' ' + px + 'px "Segoe UI", Arial, sans-serif'
    g.fillStyle = ink
    g.textAlign = align
    g.fillText(s, x, y)
  }
  function background(g: Context) {
    g.fillStyle = '#101119'
    g.fillRect(0, 0, g.canvas.width, g.canvas.height)
  }
  function chargeCount(g: Context, x: number, y: number) {
    g.drawImage(nine, x + 1, y + 13)
    g.drawImage(nine, x + 9, y + 13)
    g.drawImage(plus, x + 16, y + 13)
  }
  function slot(g: Context, icon: HTMLCanvasElement, x: number, y: number, overlay?: HTMLCanvasElement, key = '') {
    g.fillStyle = '#0A0B13'
    g.fillRect(x-1, y-1, size+2, size+2)
    if (!skills) g.imageSmoothingEnabled = true
    g.drawImage(icon, x, y, size, size)
    g.imageSmoothingEnabled = false
    g.drawImage(skills ? frame : panel, 0, 0, size+2, size+2, x-1, y-1, size+2, size+2)
    if (overlay) g.drawImage(overlay, 0, 0, size, size, x, y, size, size)
    if (skills && key) {
      text(g, key, x+2, y+9, 9, '#06070C', 'left', 700)
      text(g, key, x+1, y+8, 9, '#FFF5CB', 'left', 600)
    }
    if (!skills) chargeCount(g, x, y)
  }
  function drawExamples(overlay: HTMLCanvasElement) {
    background(hero)
    background(native)
    if (flash) {
      slot(hero, icons[0]!, 19, 19)
      hero.drawImage(overlay, 0, 0)
      for (let i = 0; i < 3; i++) slot(native, icons[i]!, 21 + i * 30, 19)
      native.drawImage(overlay, 32, 0)
    } else {
      if (skills) {
        hero.drawImage(icons[0]!, 0, 0, size, size)
        hero.drawImage(overlay, 0, 0, size, size, 0, 0, size, size)
      } else slot(hero, icons[0]!, 1, 1, overlay)
      // F2 (same icon as the close-up) and F4 are enabled. Slots either
      // side of F2 are references, not four identical active indicators.
      for (const [i, id] of [1, 0, 3, 2].entries()) {
        const pitch = skills ? 37 : 31
        const start = (native.canvas.width - (pitch * 3 + size)) >> 1
        slot(native, icons[id]!, start + i * pitch, (native.canvas.height - size) / 2,
          i % 2 ? overlay : undefined, 'F' + (i + 1))
      }
    }
  }

  function header(index: number) {
    const w = full.canvas.width, h = full.canvas.height
    const tint = '#D5BB8D'
    text(full, sheet.title, 28, 40, 26, '#F6F4FC', 'left', 650)
    text(full, sheet.side + ' × ' + sheet.side + ' px     /     ' + sheet.format + '     /     ' +
      sheet.count + ' кадров     /     ' + sheet.fps + ' кадр/с', 29, 66, 14, tint)
    if (gold) {
      text(full, 'Исходные серии', w - 353, 49, 14, '#AEB1C5', 'right')
      slot(full, icons[0]!, w-330, 27, sources[0]![index])
      text(full, 'ToggleEffect', w-287, 49, 14)
      slot(full, icons[0]!, w-175, 27, gold[index])
      text(full, 'ToggleEffectG', w-132, 49, 14)
    } else if (flash) {
      text(full, 'Установка и замена предмета', w-28, 40, 16, '#ECE8F3', 'right', 600)
      text(full, 'Одно срабатывание  ·  0,91 с', w-28, 64, 14, '#AAADC2', 'right')
    } else {
      text(full, 'Включённое состояние', w-28, 40, 16, '#ECE8F3', 'right', 600)
      text(full, 'Область 26 × 26 внутри текстуры 32 × 32', w-28, 64, 14, '#AAADC2', 'right')
    }
    for (const y of [86, 96+cellH, h-45]) rule(full, 24, y, w-48)
    for (let col = 1; col < cols; col++) rule(full, 24 + col * cellW, 99, 1, 2 * cellH - 6)
    const legend = flash ? 'Срабатывает средняя ячейка' : 'Подсветка на второй и четвёртой ячейках'
    text(full, 'Крупно ' + factor + '×    ·    Нижний ряд 1:1    ·    ' + legend, 28, h-17, 14, '#B3B7CC')
    text(full, skills ? 'L2_SkillTime.utx' : 'patch.utx', w-28, h-17, 14, tint, 'right')
  }
  function image(g: Context) {
    return g.canvas.toDataURL('image/png').split(',')[1]!
  }
  return Array.from({ length: sheet.count }, (_, index) => {
    background(full)
    background(mini)
    header(index)
    for (const [i, entry] of sheet.entries.entries()) {
      const col = i % cols, row = Math.floor(i / cols)
      const x = 24 + col * cellW, y = 96 + row * cellH
      const cx = x + cellW / 2
      const overlay = sources[i]![index]!
      drawExamples(overlay)
      const w = heroSide * factor
      const top = flash ? y + 33 : y + 44
      const name = String(i + 1).padStart(2, '0')
      text(full, name, x + 13, y+23, 12, '#878BA7')
      text(full, entry.label, cx+6, y+24, 16, '#F0EFF8', 'center', 600)
      full.drawImage(hero.canvas, Math.floor(cx - w / 2), top, w, w)
      full.drawImage(native.canvas, Math.floor(cx - native.canvas.width / 2), y + cellH - native.canvas.height - 7)
      const j = strip.indexOf(i)
      if (j === -1) continue
      const column = j % miniCols, topY = Math.floor(j / miniCols) * miniH
      const mid = 10 + (column + .5) * miniW
      if (column) rule(mini, 10 + column * miniW, topY + 14, 1, miniH - 28)
      mini.drawImage(hero.canvas, mid - w/2, topY + (flash ? 4 : skills ? 12 : 7), w, w)
      text(mini, entry.label, mid, topY + miniH - 12, 16, '#F0EFF8', 'center', 600)
    }
    return { full: image(full), mini: image(mini) }
  })
}
