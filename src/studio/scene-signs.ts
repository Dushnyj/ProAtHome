import { cyan, gold, grey, white, type ScenePainter as Painter } from './scene-draw.ts'
import { tr } from './i18n.ts'
import { state, tabLine } from './scene-controls.ts'
import { origin } from './window-geometry.ts'

export const signsLayout = {
  SSQMainBoard: [1689868, 270, 403],
  SSQStatusWnd: [1676774, 265, 344],
  SSQMainEventWnd: [1674511, 265, 353],
  SSQSealStatusWnd: [1675640, 265, 353],
} as const

const box = 'GroupBox.GroupBox_DF'
const x = origin.x + 2, y = origin.y + 54
function tree(p: Painter, festival: boolean, forecast = false) {
  const list = festival ? [tr('До 32 уровня', 'Below level 32'), tr('До 43 уровня', 'Below level 43'),
    tr('До 54 уровня', 'Below level 54'), tr('До 65 уровня', 'Below level 65'), tr('Без ограничений', 'Unlimited')] :
    [tr('Печать Алчности', 'Seal of Avarice'), tr('Печать Познания', 'Seal of Gnosis'),
      tr('Печать Раздора', 'Seal of Strife')]
  const top = forecast ? 102 : 4
  p.box(box, x + 4, y + top, 257, forecast ? 212 : 310)
  let row = y + top + 8
  for (const [i, title] of list.entries()) {
    const key = (festival ? 'festival' : 'seal') + i
    const fold = !!(p.count(key) % 2)
    const active = state(p, x + 9, row, 245, 19, key)
    const face = 'QuestWnd' + (fold ? 'Plus' : 'Minus') + 'Btn'
    p.cut('QuestWnd.' + (active ? face.toLowerCase() + '_over' : face), x + 12, row + 2, 16, 16, 'chat')
    p.label(title, x + 33, row + 15, active ? white : gold)
    row += 20
    if (fold) continue
    const data = festival ? [12500 + i * 41, 10600 + i * 29] : [52 + i * 3, 48 - i * 3]
    for (const [n, team] of [tr('Рассвет', 'Dawn'), tr('Закат', 'Dusk')].entries()) {
      p.label(team, x + 34, row + 13, grey)
      p.label(String(data[n]) + (festival ? '' : '%'), x + 247, row + 13, white, 'right')
      row += 16
    }
    row += 6
  }
}

// SSQStatusWnd_Status: the game stretches the two 8×16 source tracks to
// 165×12. Never recolour the front strips indicating which team is ahead.
function scores(p: Painter) {
  const change = p.count('update') % 3
  const dawn = 530 + 15 * change, dusk = 1000 - dawn
  for (const [v, h] of [[23, 40], [83, 75], [178, 136]] as const) p.box(box, x + 4, y + v, 257, h)
  p.label(tr('Период', 'Period'), x + 13, y + 20, gold)
  p.label(tr('Соревнование', 'Competition'), x + 81, y + 20)
  p.label(tr('Сбор камней печати', 'Seal stone collection'), x + 10, y + 40)
  p.label(tr('Фестиваль Тьмы', 'Festival of Darkness'), x + 10, y + 56)
  p.label(tr('Моё участие', 'My status'), x + 13, y + 80, gold)
  for (const [i, pair] of [
    [tr('Сторона', 'Cabal'), tr('Рассвет', 'Dawn')],
    [tr('Печать', 'Seal'), tr('Познание', 'Gnosis')],
    [tr('Камни', 'Stones'), '1 250'],
  ].entries()) {
    p.label(pair[0]!, x + 10, y + 101 + i * 17, grey)
    p.label(pair[1]!, x + 99, y + 101 + i * 17)
  }
  p.label(tr('Общий счёт', 'Overall score'), x + 10, y + 175, gold)
  for (const [i, team] of [tr('Рассвет', 'Dawn'), tr('Закат', 'Dusk')].entries()) {
    const cy = y + 184 + 18 * i
    const prefix = 'SSQWnd.ssq_bar' + (2 - i)
    const score = i ? dusk : dawn
    p.label(team, x + 10, cy + 10)
    for (const [key, width] of [['back', 165], ['1', Math.round(165 * score / 1000)]] as const)
      p.ctx.drawImage(p.get(prefix + key, 'chat')!, 0, 0, 8, 12, x + 91, cy, width, 12)
    p.label((score / 10).toFixed(1) + '%', x + 173, cy + 10, white, 'center', 10)
    const col = x + 80 + i * 91
    p.label(team, col + 42, y + 242, cyan, 'center')
    for (const [j, value] of [score - 120, 120, score].entries()) {
      p.box(box + '_Text', col, y + 247 + j * 19, 85, 16)
      p.label(String(value), col + 78, y + 259 + j * 19, j === 2 ? gold : white, 'right')
    }
  }
  for (const [i, name] of [tr('Камни', 'Stones'), tr('Фестиваль', 'Festival'), tr('Всего', 'Total')].entries())
    p.label(name, x + 10, y + 259 + i * 19, grey)
}

export function signs(p: Painter) {
  p.layer('signs', 307, 65, 286, 420, () => {
    p.pane(286, 420, tr('Семь печатей', 'Seven Signs'))
    p.box('tab.Tab_DF_bg', origin.x, origin.y + 31, 270, 370)
    tabLine(p, origin.x + 253, origin.y + 31, 12)
    const tab = p.tabs([tr('Состояние', 'Status'), tr('Фестиваль', 'Festival'), tr('Печати', 'Seals')],
      origin.x + 8, origin.y + 31, 245)
    const forecast = p.count('forecast') % 2 !== 0
    if (tab) tree(p, tab === 1)
    else if (!forecast) scores(p)
    else {
      p.label(tr('Прогноз', 'Forecast'), x + 13, y + 20, gold)
      p.box(box, x + 4, y + 23, 257, 59)
      p.label(tr('Лидируют Правители Рассвета.', 'The Lords of Dawn are leading.'), x + 12, y + 49)
      p.label(tr('Владение печатями', 'Seal control'), x + 13, y + 98, gold)
      tree(p, false, true)
    }
    p.button(tr('Обновить', 'Refresh'), x + (tab ? 90 : 48), y + 315, 85, 'update', undefined, true)
    if (!tab) p.button(forecast ? tr('Назад', 'Back') : tr('Прогноз', 'Forecast'), x + 134, y + 315,
      85, 'forecast', undefined, true)
  })
}
