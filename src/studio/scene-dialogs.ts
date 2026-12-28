import { unzlibSync } from 'fflate'
import effects from '../../assets/theme/option-skills.json' with { type: 'json' }
import { tr } from './i18n.ts'
import { cyan, emblem, gold, grey, white, type Icon, type ScenePainter as Painter } from './scene-draw.ts'
import { scroll, state, tabLine } from './scene-controls.ts'
import { origin } from './window-geometry.ts'

const { x: L, y: T } = origin
const group = 'GroupBox.GroupBox_DF'
const label = '#CDBBA5'

// Client extents (exclusive of the 8/10/8/7 frame) in the original XDAT.
// Text and values below are examples; option clicks affect only this canvas.
export const dialogGeometry = {
  options: { offset: 1015347, width: 549, height: 391 },
  character: { offset: 354595, width: 292, height: 516 },
  npc: { offset: 878457, width: 314, height: 407 },
} as const

function windowAt(p: Painter, id: keyof typeof dialogGeometry, title: string, render: () => void) {
  const size = dialogGeometry[id], w = size.width + 16, h = size.height + 17
  p.layer(id, 450 - Math.floor(w / 2), 275 - Math.floor(h / 2), w, h, () => {
    p.pane(w, h, title, true, id !== 'npc')
    render()
  })
}

// Both older tooltips are nine separate 8×8 tiles, not a rescaled frame.
// The second position in either preview samples the alternate resource.
function tipFrame(p: Painter, w: number, h: number, family: 'bars' | 'chat' | 'targets') {
  if (family === 'bars') {
    p.box('Windows.Windows_DF_TooltipBG', 0, 0, w, h)
    return
  }
  const prefix = family === 'chat' ? 'ToolTip.tooltip' : 'ToolTip.tool0'
  const xs = [0, 8, w - 8, w], ys = [0, 8, h - 8, h]
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    p.box(prefix + (1 + i + j * 3), xs[i]!, ys[j]!, xs[i + 1]! - xs[i]!, ys[j + 1]! - ys[j]!, family)
  }
}

function tip(p: Painter, skill: boolean) {
  const w = 298, h = skill ? 186 : 220
  p.layer(skill ? 'skill-tip' : 'item-tip', skill ? 460 : 142, 165, w, h, () => {
    const alternate = p.count('next') % 2 !== 0
    const name: Icon = skill ? alternate ? 's1040' : 's1086' : alternate ? 'shield' : 'sword'
    const title = skill ? alternate ? tr('Щит', 'Shield') : tr('Ускорение', 'Haste') :
      alternate ? tr('Щит Династии', 'Dynasty Shield') : tr('Меч Династии', 'Dynasty Sword')
    tipFrame(p, w, h, alternate ? 'targets' : skill ? 'chat' : 'bars')
    p.hit('move', 0, 0, w, h)
    const active = p.hit('action', 9, 8, w - 18, 38, 'next')
    p.slot(10, 9, name)
    p.label((skill ? '' : '+6 ') + title, 53, 23, active ? cyan : gold, 'left', 12, true)
    p.label(skill ? tr('Ур. ', 'Lv. ') + (alternate ? '3' : '2') + tr('  ·  Активное', '  ·  Active') :
      alternate ? tr('Щит  ·  Ранг S', 'Shield  ·  S grade') : tr('Одноручный меч  ·  Ранг S', 'One-handed sword  ·  S grade'), 53, 39, grey)
    const lines = skill ? [
      [tr('Расход MP', 'MP cost'), '38'],
      [tr('Время применения', 'Casting time'), tr('4 сек.', '4 sec.')],
      [tr('Перезарядка', 'Reuse delay'), tr('2 сек.', '2 sec.')],
    ] : [
      [alternate ? tr('Физ. Защ.', 'P. Def.') : tr('Физ. Атк.', 'P. Atk.'), alternate ? '326' : '405'],
      [alternate ? tr('Шанс блока', 'Shield rate') : tr('Маг. Атк.', 'M. Atk.'), alternate ? '20%' : '183'],
      [tr('Вес', 'Weight'), alternate ? '1 140' : '1 320'],
      [tr('Прочность', 'Durability'), tr('Неограниченно', 'Unlimited')],
      [tr('Кристаллы', 'Crystals'), 'S'],
    ]
    const rule = (y: number) => p.box('ToolTip.Tooltip_line', 11, y, w - 22, 1, 'chat')
    rule(51)
    for (const [i, row] of lines.entries()) {
      p.label(row[0]!, 13, 69 + 17 * i, label)
      p.label(row[1]!, w - 13, 69 + 17 * i, white, 'right')
    }
    rule(h - 72)
    p.label(skill ? tr('Эффект', 'Effect') : tr('Дополнительные свойства', 'Additional effects'), 13, h - 55, gold)
    const description = skill ? alternate ?
      [tr('Увеличивает Физ. Защ. цели на 15%.', "Increases the target's P. Def. by 15%."), tr('Время действия: 20 мин.', 'Duration: 20 min.')] :
      [tr('Увеличивает скорость атаки цели на 33%.', "Increases the target's Atk. Spd. by 33%."), tr('Время действия: 20 мин.', 'Duration: 20 min.')] :
      alternate ? [tr('Защита от огня +60', 'Fire defense +60'), tr('Защита от воды +60', 'Water defense +60')] :
        [tr('Атака огнём +150', 'Fire attack +150'), tr('Увеличивает шанс критической атаки.', 'Increases the chance of a critical hit.')]
    for (const [i, line] of description.entries()) p.label(line, 13, h - 35 + i * 17, i ? white : cyan)
  })
}

export function tooltips(p: Painter) {
  tip(p, false)
  tip(p, true)
}

// NPCDialogWnd uses the large CT1 background, its own FrameCtrl close key,
// and HtmlViewerBg at (6,34), not a stretched legacy npc1_back texture.
export function npc(p: Painter) {
  windowAt(p, 'npc', tr('Чат', 'Chat'), () => {
    const x = L + 314 - 7 - 15, y = T + 8
    const hovered = p.hit('close', x, y, 15, 15)
    const close = hovered ? p.options.pressed ? 'FrameCloseOnBtn' : 'frameclosebtn_over' : 'FrameCloseBtn'
    p.cut('FRAMECTRL.' + close, x, y, 15, 15, 'chat')
    p.box(group, L + 6, T + 34, 302, 359)
    const step = p.chosen('story', 4)
    const left = L + 15
    p.label(tr('Хранитель Портала Кларисса:', 'Gatekeeper Clarissa:'), left, T + 55, gold, 'left', 12, true)
    const paragraphs = [
      [tr('Добро пожаловать в Гиран, путешественник!', 'Welcome to Giran, traveler!'),
        tr('Я помогу Вам переместиться в другой город.', 'I can help you travel to another town.'),
        tr('Куда Вы хотите отправиться?', 'Where would you like to go?')],
      [tr('Выберите место назначения.', 'Choose your destination.'),
        tr('Стоимость перемещения указана в аденах.', 'The travel fee is shown in adena.')],
      [tr('В городе много лавок. Торговая площадь', 'There are many shops in town. You will find'),
        tr('находится рядом с Храмом Эйнхасад.', 'the market near the Temple of Einhasad.')],
      [tr('На юге от города находится гавань.', 'The harbor lies to the south of town.'),
        tr('Обратитесь к капитану у причала.', 'Speak to the captain on the pier.')],
    ]
    for (const [i, line] of paragraphs[step]!.entries()) p.label(line, left, T + 83 + i * 17)
    const links: [string, number][] = step === 0 ? [
      [tr('Телепортироваться', 'Teleport'), 1], [tr('Узнать о городе', 'Ask about town'), 2],
      [tr('Узнать о гавани', 'Ask about the harbor'), 3],
    ] : step === 1 ? [
      [tr('Аден', 'Aden') + '  (9 400)', 0], [tr('Дион', 'Dion') + '  (3 400)', 0],
      [tr('Глудио', 'Gludio') + '  (6 800)', 0], [tr('Назад', 'Back'), 0],
    ] : [[tr('Назад', 'Back'), 0]]
    for (const [i, [text, next]] of links.entries()) {
      const row = T + 148 + i * 25
      const hot = p.hit('action', left, row - 14, 276, 20, 'story' + next)
      p.label('»  ' + text, left, row, hot ? white : '#88BDF2')
    }
    const hot = p.hit('close', left, T + 360, 276, 21)
    p.label(tr('Завершить разговор', 'End conversation'), left, T + 375, hot ? white : '#88BDF2')
  })
}

// Use the same decoded bar providers as the HUD. DetailStatusWnd has 94px
// EXP and 103px CP/HP/MP strips; the EXP end caps here are the regular ones.
function statusGauge(p: Painter, stat: 'CP' | 'HP' | 'MP' | 'EXP', x: number, y: number, fill: number, text: string) {
  const width = stat === 'EXP' ? 94 : 103
  for (const [prefix, w] of [['_bg_', width], ['_', fill]] as const) {
    for (const side of ['Left', 'Center', 'Right']) {
      const tile = p.get('Gauges.Gauge_DF_Large_' + stat + prefix + side)!
      const dx = side === 'Left' ? 0 : side === 'Center' ? 4 : w - 4
      p.ctx.drawImage(tile, 0, 0, 4, 12, x + dx, y, side === 'Center' ? w - 8 : 4, 12)
    }
  }
  const numbers = emblem('numbers', 256, 16)
  const left = x + Math.floor((width - text.length * 8) / 2)
  for (const [i, c] of [...text].entries()) {
    const u = '0123456789HMP/%,C:Exp'.indexOf(c)
    p.ctx.drawImage(numbers, u * 8, 0, 8, 13, left + i * 8, y, 8, 13)
  }
}

function profile(p: Painter) {
  const choice = p.count('ability') % 3
  const s = state(p, L + 220, T + 76, 60, 28, 'ability')
  const ability = 'DetailStatusWnd.abilityIcon_'
  p.cut(ability + 'ABC'[choice] + ['_default', '_over', '_down'][s], L + 220, T + 76, 60, 28, 'vitality')
  if (p.options.frame !== undefined) p.put(ability + 'ani' + String(1 + p.options.frame % 10).padStart(2, '0'),
    L + 218, T + 74, 'vitality')
  p.label('MoonCat', L + 11, T + 51, gold, 'left', 12, true)
  p.label(tr('Клан', 'Clan'), L + 11, T + 70, label)
  p.ctx.drawImage(emblem('party', 16, 32), 0, 0, 16, 12, L + 68, T + 61, 16, 12)
  p.label('Luna', L + 87, T + 70)
  p.label(tr('Статус', 'Status'), L + 11, T + 86, label)
  p.label(tr('Барон', 'Baron'), L + 66, T + 86)
  p.label(tr('Ур.', 'Lv.'), L + 12, T + 102, label)
  p.label('85  ' + tr('Магистр Магии', 'Archmage'), L + 34, T + 102)
  for (const [i, stat] of ['CP', 'HP', 'MP', 'EXP', 'SP', 'GS'].entries())
    p.label(stat, L + (i < 3 ? 11 : 155), T + 120 + i % 3 * 14, label)
  statusGauge(p, 'CP', L + 40, T + 109, 20, '678/3549')
  statusGauge(p, 'HP', L + 40, T + 123, 85, '10207/12351')
  statusGauge(p, 'MP', L + 40, T + 137, 102, '5019/5053')
  statusGauge(p, 'EXP', L + 186, T + 109, 94, tr('100,00%', '100.00%'))
  p.cut('DetailStatusWnd.Icon_df_LifeForce_01', L + 177, T + 109, 9, 12, 'vitality')
  p.box('Misc.Misc_DF_SP_Back', L + 177, T + 123, 103, 13)
  p.box('DetailStatusWnd.Misc_DF_GS_Back_' + [9, 5, 12][choice], L + 177, T + 137, 103, 12, 'vitality')
  p.label('84 458 315', L + 275, T + 134, white, 'right')
  p.label(['12 460', '9 856', '14 190'][choice]!, L + 275, T + 147, white, 'right')
}

export function character(p: Painter) {
  windowAt(p, 'character', tr('Статус', 'Status'), () => {
    // GroupBox1…6 and their dividers in layout.bin @376644…379555.
    for (const [i, [y, h]] of ([[35, 121], [176, 89], [285, 41], [346, 41], [407, 25], [452, 56]] as const).entries()) {
      p.box(group, L + 5, T + y, 281, h)
      if (i) p.label([tr('Битва', 'Combat'), tr('Параметры', 'Stats'), tr('Общение', 'Social'),
        tr('Атака стихией', 'Attack attribute'), tr('Защита от стихий', 'Defense attributes')][i - 1]!, L + 17, T + y - 5, gold)
    }
    for (const [x, y, h] of [[148, 107, 44], [148, 182, 78], [98, 290, 30], [191, 290, 30],
      [148, 351, 30], [148, 411, 17], [148, 457, 47]] as const)
      p.box('Divider.Divider_DF', L + x, T + y, 2, h)
    profile(p)
    const pair = (y: number, a: string, value: string, b: string, other: string) => {
      p.label(a, L + 11, T + y + 10, label)
      p.label(value, L + 142, T + y + 10, white, 'right')
      p.label(b, L + 155, T + y + 10, label)
      p.label(other, L + 279, T + y + 10, white, 'right')
    }
    pair(182, tr('Физ. Атк.', 'P. Atk.'), '1 236', tr('Маг. Атк.', 'M. Atk.'), '4 947')
    pair(198, tr('Физ. Защ.', 'P. Def.'), '1 402', tr('Маг. Защ.', 'M. Def.'), '1 659')
    pair(214, tr('Точность', 'Accuracy'), '126', tr('Уклонение', 'Evasion'), '119')
    pair(230, tr('Крит. Атк.', 'Crit. Rate'), '95', tr('Скорость', 'Speed'), '189')
    pair(246, tr('Скор. Атк.', 'Atk. Spd.'), '584', tr('Скор. Маг.', 'Casting Spd.'), '1 488')
    for (const [i, name] of ['STR', 'DEX', 'CON', 'INT', 'WIT', 'MEN'].entries()) {
      const y = T + (i < 3 ? 301 : 317)
      p.label(name, L + [11, 105, 198][i % 3]!, y, label)
      p.label(['22', '21', '27', '46', '26', '35'][i]!, L + [93, 186, 279][i % 3]!, y, white, 'right')
    }
    pair(352, tr('Карма', 'Karma'), '0', tr('Слава', 'Fame'), '7 560')
    pair(368, 'PvP/PK', '154 / 0', tr('Рекомендации', 'Recommend'), '97')
    pair(413, tr('Стихия', 'Attribute'), tr('Огонь', 'Fire'), tr('Атака стихией', 'Attack value'), '300')
    pair(458, tr('Огонь', 'Fire'), '120', tr('Вода', 'Water'), '180')
    pair(474, tr('Ветер', 'Wind'), '160', tr('Земля', 'Earth'), '120')
    pair(490, tr('Святость', 'Holy'), '180', tr('Тьма', 'Dark'), '150')
  })
}

// All five content windows share the OptionWnd anchor (+3,+55) and 542×332
// client size. The native controls below use coordinates local to that anchor.
const OX = L + 3, OY = T + 55
const box = (p: Painter, x: number, y: number, w: number, h: number) => p.box(group, OX + x, OY + y, w, h)
const title = (p: Painter, x: number, y: number, text: string) => p.label(text, OX + x, OY + y + 10, gold)
function check(p: Painter, key: string, x: number, y: number, text: string, initial = true, width = 112) {
  const name = key + '-'
  const on = p.chosen(name, 2, Number(initial)) === 1
  const hot = p.hit('action', OX + x, OY + y, width, 15, name + Number(!on))
  p.cut('Control.CheckBox' + (on ? '_checked' : ''), OX + x, OY + y, 12, 12, 'targets')
  p.label(text, OX + x + 17, OY + y + 10, hot ? cyan : white)
  return on
}

function smallButton(p: Painter, x: number, y: number, w: number, text: string, action: string) {
  const s = state(p, OX + x, OY + y, w, 25, action)
  p.box('Button.Button_DF_Small' + ['', '_Over', '_Down'][s], OX + x, OY + y, w, 25)
  p.label(text, OX + x + Math.floor(w / 2), OY + y + 16 + Number(s === 2), s === 1 ? gold : white, 'center')
}

function slider(p: Painter, key: string, y: number, text: string, value: number) {
  const x = OX + 375, top = OY + y
  p.label(text, OX + 284, top + 14)
  p.box('Button.slider_back', x, top, 160, 19, 'chat')
  const pos = p.chosen(key + '-', 11, value)
  for (let i = 0; i <= 10; i++) {
    const left = Math.round(i * 160 / 11)
    p.hit('action', x + left, top, Math.round((i + 1) * 160 / 11) - left, 19, key + '-' + i)
    if (i > 0 && i < 10) p.cut('Button.slider_mark', x + 6 + Math.round(i * 14.4), top, 4, 19, 'chat')
  }
  const hot = p.over(x, top, 160, 19)
  p.cut('Button.slider_cursor' + (hot ? p.options.pressed ? '_down' : '_over' : ''),
    x + Math.round(pos * 14.4), top - 1, 16, 21, 'chat')
  p.label(tr('Мин.', 'Min.'), x, top + 29, grey)
  p.label(tr('Макс.', 'Max.'), x + 160, top + 29, grey, 'right')
}

// Draw the open menu after all other controls so it also wins hit-testing.
function choices(p: Painter) {
  let menu: (() => void) | undefined
  const field = (key: string, right: boolean, y: number, text: string, options: string[], width = 157) => {
    const x = OX + (right ? 536 : 264) - width, top = OY + y
    const name = 'list-' + key + '-'
    const selected = p.chosen(name, options.length)
    const open = [...(p.options.actions?.keys() ?? [])].at(-1) === 'options:' + name + 'show'
    const s = state(p, x, top, width, 17, name + (open ? selected : 'show'))
    p.label(text, OX + (right ? 284 : 12), top + 13, label)
    p.box('EditBox.EditBox_DF_bg', x, top, width, 17)
    p.put('Combobox.Combobox_DF_Btn' + ['', '_Over', '_Down'][s], x + width - 16, top)
    p.label(options[selected]!, x + 6, top + 13)
    if (open) menu = () => {
      p.box('Combobox.ComboBox_DF_Dropmenu_Bg', x, top + 17, width, 4 + options.length * 17)
      options.forEach((v, i) => {
        const yy = top + 19 + i * 17
        const hover = p.hit('action', x, yy, width, 17, name + i)
        if (hover) p.box('Combobox.combobox_DF_select', x + 2, yy + 1, width - 4, 15)
        p.label(v, x + 6, yy + 13, i === selected ? gold : white)
      })
    }
  }
  return { field, draw: () => menu?.() }
}

function audioPage(p: Painter, field: ReturnType<typeof choices>['field']) {
  for (const [x, y, w, h] of [[3,21,266,82], [3,124,266,99], [3,244,266,49], [275,21,265,27], [275,69,265,224]] as const)
    box(p, x, y, w, h)
  title(p, 12, 7, tr('Интерфейс', 'Interface'))
  title(p, 12, 110, tr('Дополнительно', 'Misc. Settings'))
  title(p, 12, 230, tr('Производительность', 'Game Performance'))
  title(p, 284, 7, tr('Скриншоты', 'Screenshot Settings'))
  title(p, 284, 55, tr('Звук', 'Audio'))
  field('language', false, 26, tr('Язык', 'Language'), [tr('Русский', 'English'), tr('Английский', 'Russian')])
  field('capture', true, 26, tr('Качество', 'Screenshot'), [tr('Высокое (*.jpg)', 'High (*.jpg)'), 'BMP', 'PNG'])
  check(p, 'transparent', 11, 51, tr('Прозрачность', 'Transparent'), false)
  smallButton(p, 184, 45, 82, tr('Сброс', 'Reset'), 'defaults')
  p.box('Divider.Divider_DF_Ver', OX + 9, OY + 73, 254, 2)
  check(p, 'alphaChat', 11, 83, tr('Прозр. чат', 'Sheer Chat'))
  check(p, 'alphaBar', 137, 83, tr('Прозр. панель', 'Sheer Shortcuts'))
  const checks = [
    tr('Обучение', 'Tutorial'), tr('Названия зон', 'Region Names'), tr('Название окна', 'Window title'),
    tr('Слежение', 'Tracking'), tr('3D указатель', '3D Arrow'), tr('Игровые советы', 'Game Tips'),
    tr('Вещи на земле', 'Dropped items'), tr('Показ FPS', 'Display FPS'),
    tr('Мин. FPS в фоне', 'Min. background FPS'), tr('Максимум 60 FPS', 'Maximum 60 FPS'),
  ]
  for (const [i, text] of checks.entries()) {
    const col = i < 6 ? Math.floor(i / 3) : Math.floor((i - 6) / 2)
    const y = i < 6 ? 132 + i % 3 * 21 : 252 + i % 2 * 21
    check(p, 'audio' + i, col ? 137 : 11, y, text, ![1, 8, 9].includes(i), 125)
  }
  for (const [i, name] of [tr('Эффекты', 'SFX volume'), tr('Музыка', 'Music volume'),
    tr('Система', 'System voice'), tr('Обучение', 'Tutorial voice')].entries()) {
    slider(p, 'sound' + i, 73 + i * 46, name, [8, 3, 6, 4][i]!)
    p.box('Divider.Divider_DF_Ver', OX + 281, OY + 110 + i * 46, 254, 2)
  }
  check(p, 'mute', 283, 273, tr('Без звука', 'Mute all'), false)
}

function videoPage(p: Painter, field: ReturnType<typeof choices>['field']) {
  box(p, 3, 21, 266, 159)
  box(p, 3, 201, 266, 92)
  box(p, 275, 21, 265, 137)
  box(p, 275, 179, 265, 114)
  title(p, 12, 7, tr('Настройки изображения', 'Display Settings'))
  title(p, 12, 187, tr('Настройки детализации', 'Graphic Detail Settings'))
  title(p, 284, 7, tr('Настройки радиуса обзора', 'View Range Settings'))
  title(p, 284, 165, tr('Отображение имён', 'Name Settings'))
  const quality = [tr('Высокая', 'High'), tr('Средняя', 'Medium'), tr('Низкая', 'Low')]
  field('display', false, 26, tr('Режим экрана', 'Display mode'), [tr('Оконный', 'Windowed'), tr('Полный экран', 'Full screen')])
  field('size', false, 48, tr('Разрешение', 'Resolution'), ['1920 × 1080', '1600 × 900', '1280 × 720'])
  field('rate', false, 70, tr('Частота', 'Refresh rate'), ['120 Hz', '75 Hz', '60 Hz'])
  field('gamma', false, 92, tr('Яркость', 'Gamma'), ['1.0', '0.8', '1.2'])
  field('texture', false, 114, tr('Текстуры', 'Textures'), quality)
  field('model', false, 136, tr('Детализация', 'Model detail'), quality)
  field('motion', false, 158, tr('Анимация', 'Motion detail'), quality)
  field('aa', false, 206, tr('Сглаживание', 'Anti-aliasing'), ['4×', '2×', tr('Выкл.', 'Off')])
  for (const [i, key] of [tr('Местность', 'Terrain range'), tr('Персонажи', 'PC / NPC range'),
    tr('Имена', 'Name range'), tr('Погода', 'Weather')].entries()) field('range' + i, true, 26 + 22 * i, key, quality)
  p.box('Divider.Divider_DF_Ver', OX + 281, OY + 116, 254, 2)
  slider(p, 'characters', 122, tr('Лимит PC / NPC', 'PC / NPC limit'), 7)
  const checks = [
    tr('Тени', 'Shadows'), tr('Туман', 'Fog'), tr('Трава', 'Ground detail'),
    tr('Фильтр текстур', 'Texture filter'), tr('GPU анимация', 'GPU animation'), tr('Мин. настройки', 'Lower detail'),
    tr('Своё имя', 'Your name'), tr('Монстры', 'Monsters'), tr('Другие игроки', 'Other players'),
    tr('Члены клана', 'Clan members'), tr('Члены группы', 'Party members'), tr('Обычные игроки', 'General players'),
  ]
  for (const [i, text] of checks.entries())
    check(p, 'video' + i, [11,137,283,409][Math.floor(i / 3)]!, (i < 6 ? 231 : 187) + i % 3 * 21, text, i !== 5)
}

function gamePage(p: Painter, field: ReturnType<typeof choices>['field']) {
  box(p, 3, 21, 266, 28)
  box(p, 3, 70, 266, 131)
  box(p, 3, 222, 266, 71)
  box(p, 275, 21, 265, 272)
  title(p, 12, 7, tr('Настройки чата', 'Chat Settings'))
  title(p, 12, 56, tr('Отображение окон', 'Window Settings'))
  title(p, 12, 208, tr('Система игры', 'Game System'))
  title(p, 284, 7, tr('Дополнительно', 'Misc. Settings'))
  check(p, 'code', 11, 29, tr('Автокод', 'Auto Code'), false)
  check(p, 'radar', 11, 78, tr('Радар', 'Radar'))
  check(p, 'notice', 11, 99, tr('Уведомления', 'Notifications'))
  check(p, 'services', 137, 78, tr('Сервисы', 'Services'))
  check(p, 'timer', 137, 99, tr('Таймер награды', 'Reward Timer'))
  field('loot', false, 227, tr('Подбор', 'Looting'), [tr('По очереди', 'By turn'), tr('Случайно', 'Random')], 146)
  const checks = [tr('Отказ от дуэли', 'Decline duels'), tr('Отказ от группы', 'Deny party req.'),
    tr('Отказ от торговли', 'Decline trades'), tr('Отказ от действий', 'Deny couple req.')]
  for (const [i, t] of checks.entries()) check(p, 'decline' + i, i < 2 ? 11 : 137, 252 + i % 2 * 21, t, false)
  field('target', true, 26, tr('Следующая цель', 'Next target'), [tr('Ближайшая', 'Closest'), tr('Любая', 'Any')], 146)
  field('head', true, 48, tr('Хэд-эффекты', 'Overhead effects'), [tr('Включены', 'On'), tr('Выключены', 'Off')], 146)
  field('match', true, 70, tr('Оповещение о бое', 'Match alert'), [tr('За 10 сек.', '10 sec.'), tr('За 5 сек.', '5 sec.')], 146)
  const combat = [tr('Урон на экране', 'Damage'), tr('Умения цели', "Target's skills"), tr('Большие стрелы', 'Large arrows'),
    tr('Снятые баффы', 'Canceled buffs'), tr('Дебаффы цели', "Target's debuffs"), tr('Быстрое удаление', 'Quick removal')]
  for (const [i, t] of combat.entries()) check(p, 'combat' + i, i < 3 ? 283 : 409, 95 + i % 3 * 21, t)
}

let skillSheet: HTMLCanvasElement | undefined
function icons() {
  if (!skillSheet) {
    const bytes = unzlibSync(Uint8Array.from(atob(effects.data), c => c.charCodeAt(0)))
    const sheet = document.createElement('canvas')
    sheet.width = 16
    sheet.height = 16 * effects.count
    sheet.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(bytes), sheet.width, sheet.height), 0, 0)
    skillSheet = sheet
  }
  return skillSheet
}

function otherPage(p: Painter) {
  title(p, 12, 7, tr('Отображать над головой', 'Overhead Effect Settings'))
  title(p, 284, 7, tr('Отображать в дебаффах', 'Debuff Settings'))
  box(p, 3, 21, 266, 272)
  box(p, 275, 21, 265, 272)
  // HeadEffectArea and DebuffArea: only the visible page, 18px row pitch.
  for (const [i, { tile, name }] of effects.rows.entries()) {
    const head = i < 30, row = head ? i % 15 : i % 10
    const x = (head ? 5 : 277) + (head ? i < 15 ? 6 : 131 : i < 40 ? 6 : 130)
    const y = 23 + row * 18
    p.ctx.drawImage(icons(), 0, tile * 16, 16, 16, OX + x, OY + y, 16, 16)
    check(p, 'show' + i, x + 20, y + 2, name, i % 4 !== 2, 94)
  }
  scroll(p, OX + 252, OY + 22, 270, 93)
}

function shortcutPage(p: Painter) {
  box(p, 3, 4, 537, 27)
  check(p, 'enter', 11, 11, tr('Чат с Enter', 'Enter Chat'))
  smallButton(p, 447, 5, 93, tr('По умолчанию', 'Reset'), 'defaults')
  p.box('tab.Tab_DF_bg', OX, OY + 34, 543, 263)
  tabLine(p, OX + 407, OY + 34, 132)
  const tabs = [tr('Основные', 'General'), tr('Чат с Enter', 'Enter Chat'), tr('Корабль', 'Airship'), tr('Трансформация', 'Flying Transform')]
  const mode = p.chosen('keys-', 4)
  for (const [i, text] of tabs.entries()) {
    const x = OX + 7 + Math.round(394 * i / 4), w = OX + 7 + Math.round(394 * (i + 1) / 4) - x
    const hover = p.hit('action', x, OY + 34, w, 23, 'keys-' + i)
    const kind = mode === i ? 'Selected' : 'Unselected' + (hover ? '_Over' : '')
    p.box('tab.Tab_DF_Tab_' + kind, x, OY + 34, w, 23)
    p.label(text, x + Math.floor(w / 2), OY + 49, mode === i ? white : grey, 'center')
  }
  box(p, 4, 61, 535, 109)
  const headers = [tr('Действие', 'Action'), tr('Клавиша', 'Key'), tr('Дополнительно', 'Alternate key')]
  for (const [i, width] of [215, 159, 159].entries()) {
    const x = OX + [5, 220, 379][i]!
    const kind = state(p, x, OY + 62, width, 19)
    p.box('ListCtrl.ListCTRL_DF_Title' + ['', '_Over', '_Down'][kind], x, OY + 62, width, 19)
    p.label(headers[i]!, x + Math.floor(width / 2), OY + 75, white, 'center')
  }
  p.box('ListCtrl.ListCTRL_DF_Decoration', OX + 5, OY + 62, 533, 19)
  const row = p.chosen('selected-', 5)
  const keys = ['F1', 'F2', 'F3', 'F4', 'F5']
  for (const [i, key] of keys.entries()) {
    const y = OY + 81 + i * 17
    const hot = p.hit('action', OX + 6, y, 514, 17, 'selected-' + i)
    if (i % 2) p.box('GroupBox.GroupBox_df_LineBack', OX + 6, y, 512, 17)
    if (i === row || hot) p.box('Combobox.combobox_DF_select', OX + 6, y, 512, 17)
    p.label(tr('Панель', 'Shortcut') + ' ' + (mode + 1) + ' / ' + (i + 1), OX + 14, y + 13, row === i ? gold : white)
    p.label(key, OX + 299, y + 13, white, 'center')
    p.label('—', OX + 450, y + 13, grey, 'center')
  }
  scroll(p, OX + 521, OY + 81, 85, 23)
  title(p, 10, 174, tr('Назначить клавишу', 'Assign shortcut'))
  box(p, 4, 191, 535, 50)
  p.label(tr('Комбинация клавиш', 'Shortcut to assign'), OX + 10, OY + 207)
  p.box('EditBox.EditBox_DF_bg', OX + 303, OY + 195, 232, 16)
  p.label(keys[row]!, OX + 310, OY + 207)
  smallButton(p, 460, 213, 78, tr('Изменить', 'Change'), 'edit')
  box(p, 4, 245, 535, 47)
  p.label(tabs[mode]! + '  ·  ' + tr('Панель', 'Shortcut') + ' ' + (mode + 1) + ' / ' + (row + 1), OX + 12, OY + 263, gold)
  p.label(tr('Текущая клавиша: ', 'Current key: ') + keys[row]!, OX + 12, OY + 280)
}

export function options(p: Painter) {
  windowAt(p, 'options', tr('Настройки', 'Options'), () => {
    p.box('tab.Tab_DF_bg', L + 1, T + 31, 548, 324)
    tabLine(p, L + 503, T + 31, 41)
    const tabs = [tr('Видео', 'Video'), tr('Звук / Система', 'Audio / System'), tr('Игра', 'Game'),
      tr('Прочее', 'Misc'), tr('Клавиши', 'Shortcut')]
    const active = p.chosen('tab', tabs.length, 1)
    for (const [i, text] of tabs.entries()) {
      const x = L + 8 + i * 99
      const hot = p.hit('action', x, T + 31, 99, 23, 'tab' + i)
      const kind = active === i ? 'Selected' : 'Unselected' + (hot ? '_Over' : '')
      p.box('tab.Tab_DF_Tab_' + kind, x, T + 31, 99, 23)
      p.label(text, x + 49, T + 46, i === active ? white : grey, 'center')
    }
    const combo = choices(p)
    switch (active) {
      case 0: videoPage(p, combo.field); break
      case 1: audioPage(p, combo.field); break
      case 2: gamePage(p, combo.field); break
      case 3: otherPage(p); break
      case 4: shortcutPage(p); break
    }
    for (const [i, name] of [tr('Принять', 'OK'), tr('Отменить', 'Cancel'), tr('Применить', 'Apply')].entries()) {
      const x = OX + 141 + i * 88, y = OY + 303
      p.button(name, x, y, 85, undefined, undefined, true)
      if (i !== 2) p.hit('close', x, y, 85, 27)
    }
    combo.draw()
  })
}
