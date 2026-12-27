import { arenas, results } from '../../src/theme/olympiad-paint.ts'
import { cyan, gold, grey, white, type ScenePainter as Painter } from './scene-draw.ts'
import { tr } from './i18n.ts'

type Atlas = typeof arenas | typeof results
// The composition is a sample. Both panels and their button states come
// directly from the original GFx DDS subrects, not from CT1 chrome.
const matches = [
  ['MoonCat', 'Astra', '18 642', '11 027'],
  ['Selene', 'Noctis', '12 704', '8 148'],
  ['Shiro', 'Vesper', '20 615', '19 905'],
  ['Altair', 'Luna', '17 362', '15 172'],
  ['Draco', 'SilverWing', '9 862', '8 471'],
  ['Lyra', 'Orion', '11 754', '9 802'],
] as const

function shell(p: Painter, shape: Atlas, title: string) {
  const { width, height, close } = shape
  p.hit('move', 0, 0, width, 38)
  p.cut(shape.path, 0, 0, width, height, 'olympiad')
  p.label(title, width / 2, 29, white, 'center', 12, true)
  p.hit('close', width - 32, 13, 21, 20)
  p.cut(shape.path, width - 28, 16, 14, 16, 'olympiad', ...close)
}

function button(p: Painter, shape: Atlas, text: string, x: number, y: number, action: string) {
  const over = p.hit('action', x, y, 124, 25, action)
  const down = over && p.options.pressed
  const [u, v] = down ? shape.pressed : over ? shape.hover : shape.normal
  p.cut(shape.path, x, y, 124, 25, 'olympiad', u, v)
  p.label(text, x + 62, y + (down ? 17 : 16), over ? gold : white, 'center')
}

function heading(p: Painter, shape: Atlas, names: string[], widths: number[], top: number) {
  let x = 14
  const header = p.get(shape.path, 'olympiad')!
  for (const [i, title] of names.entries()) {
    const w = widths[i]!
    // Only the flat centre of the 21px header strip stretches.
    p.ctx.drawImage(header, shape === arenas ? 769 : 831, 33, 117, 21, x, top, w - 1, 21)
    p.label(title, x + w / 2, top + 14, grey, 'center')
    x += w
  }
}

function arenaList(p: Painter, selected: number) {
  shell(p, arenas, tr('Великая Олимпиада — список арен', 'Grand Olympiad — arenas'))
  heading(p, arenas, [tr('Арена', 'Arena'), tr('Участники', 'Participants'), tr('Статус', 'Status'),
    tr('Просмотр', 'View')], [80, 196, 114, 148], 47)
  for (const [i, [winner, loser]] of matches.entries()) {
    const top = 72 + 43 * i
    const hot = p.hit('action', 14, top, 538, 42, 'match' + i)
    const active = selected === i
    if (i % 2 || hot || active) {
      p.ctx.save()
      p.ctx.globalAlpha = active ? .33 : hot ? .21 : .08
      p.ctx.drawImage(p.get(arenas.path, 'olympiad')!, 568, 2, 62, 60, 14, top, 538, 42)
      p.ctx.restore()
    }
    const y = top + 25
    p.label(String(i + 1).padStart(2, '0'), 54, y, active ? gold : white, 'center')
    p.label(winner, 177, y, white, 'right')
    p.label('vs', 192, y, grey, 'center')
    p.label(loser, 207, y)
    p.label(tr('Завершён', 'Finished'), 347, y, grey, 'center')
    button(p, arenas, tr('Результаты', 'Results'), 416, top + 8, 'result' + i)
  }
  p.label(tr('Выбрана арена № ', 'Selected arena: ') + (selected + 1), 23, 359, gold)
  button(p, arenas, tr('Закрыть', 'Close'), 416, 342, 'dismiss')
  p.hit('close', 416, 342, 124, 25)
}

function score(p: Painter, index: number) {
  const [winner, loser, first, second] = matches[index]!
  shell(p, results, tr('Великая Олимпиада — результаты', 'Grand Olympiad — results'))
  p.label(tr('Арена № ', 'Arena ') + (index + 1), 30, 75, gold, 'left', 13, true)
  p.label(tr('Бой завершён', 'Match finished'), 598, 75, grey, 'right')
  heading(p, results, [tr('Итог', 'Outcome'), tr('Персонаж', 'Character'), tr('Урон', 'Damage'),
    tr('Очки', 'Points')], [140, 180, 160, 120], 104)
  for (const i of [0, 1]) {
    const top = 126 + 52 * i
    if (p.over(14, top, 600, 51)) {
      p.ctx.save()
      p.ctx.globalAlpha = .18
      p.ctx.drawImage(p.get(results.path, 'olympiad')!, 630, 2, 62, 60, 14, top, 600, 51)
      p.ctx.restore()
    }
    const y = top + 29
    p.label(i ? tr('Поражение', 'Defeat') : tr('Победа', 'Victory'), 84, y, i ? grey : gold, 'center')
    p.label(i ? loser : winner, 244, y, white, 'center', 12, true)
    p.label(i ? second : first, 414, y, white, 'center')
    p.label(i ? '−10' : '+10', 554, y, i ? '#F99B94' : cyan, 'center')
  }
  button(p, results, tr('К списку', 'Back to list'), 252, 238, 'result' + matches.length)
}

export function olympiad(p: Painter) {
  const selected = p.chosen('match', matches.length, 0, 'olympiad')
  const result = p.chosen('result', matches.length + 1, matches.length, 'olympiad')
  const showScore = result < matches.length
  const { width, height } = showScore ? results : arenas
  p.layer('olympiad', 450 - width / 2, 275 - height / 2, width, height, () =>
    showScore ? score(p, result) : arenaList(p, selected))
}
