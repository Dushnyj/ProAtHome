import { cyan, gold, grey, icon, white, type Icon, type ScenePainter as Painter } from './scene-draw.ts'
import { sprite } from './scene-sprites.ts'
import { origin } from './window-geometry.ts'
import { tr } from './i18n.ts'

// Client sizes and compact name offsets from the original Scryde layout.bin.
// Positions on the sample desktop are deliberately separate from parent-relative
// coordinates: a player can move the windows, not the controls inside them.
export const craftLayout = {
  ItemEnchantWnd: [548506, 262, 233],
  ItemEnchantDrawerWnd: [540784, 356, 236],
  MagicSkillDrawerWnd: [634475, 447, 513],
  RefineryWnd: [1348102, 265, 257],
  AttributeEnchantWnd: [85488, 254, 382],
  AttributeRemoveWnd: [91409, 254, 378],
  RecipeBookWnd: [1245987, 256, 404],
  RecipeManufactureWnd: [1260626, 254, 407],
  RecipeTreeWnd: [1273654, 254, 422],
  MacroListWnd: [631225, 252, 404],
  MacroEditWnd: [619592, 273, 394],
} as const

const { x: L, y: T } = origin
const slots = 'ItemWindow.ItemWindow_DF_Slotbox_2x2'
const frame = 'ItemWindow.ItemWindow_DF_Frame'
const skill = 'SkillWnd.SkillWnd_DF_'
const refine = 'RefineryWnd.refineslot'
const gear: Icon[] = ['sword', 'staff', 'dagger', 'shield', 'ring', 'bow', 'spear', 'boots', 'helmet', 'armor', 'gloves', 'legs']

function windowAt(p: Painter, id: keyof typeof craftLayout, x: number, y: number, title: string, draw: () => void) {
  const [, w, h] = craftLayout[id]
  const width = w + 2 * L, height = h + T + 7
  p.layer(id, x, y, width, height, () => {
    p.pane(width, height, title)
    draw()
  })
}

function drawer(p: Painter, id: 'MagicSkillDrawerWnd' | 'ItemEnchantDrawerWnd', x: number, y: number, draw: () => void) {
  // The actual drawer texture starts 27 px below the root. It has no second
  // large title frame. Place the visible plate at (x,y) on the sample desktop.
  const [, w, h] = craftLayout[id]
  p.layer(id, x, y, w, h - 27, () => {
    p.box('Windows.Windows_DF_Drawer_Bg', 0, 0, w, h - 27)
    p.hit('move', 0, 0, w, 30)
    draw()
  })
}

function inset(p: Painter, x: number, y: number, w: number, h: number, text = false) {
  p.box('GroupBox.GroupBox_DF' + (text ? '_Text' : ''), x, y, w, h)
}

function state(p: Painter, x: number, y: number, w: number, h: number, action?: string) {
  return p.hit('action', x, y, w, h, action) ? p.options.pressed ? 2 : 1 : 0
}

function smallButton(p: Painter, label: string, x: number, y: number, width: number, action: string) {
  const s = state(p, x, y, width, 25, action)
  p.box('Button.Button_DF_Small' + ['', '_Over', '_Down'][s], x, y, width, 25)
  p.label(label, x + Math.floor(width / 2), y + (s === 2 ? 17 : 16), s === 1 ? gold : white, 'center')
}

function close(p: Painter, x: number, y: number, width: number) {
  p.button(tr('Закрыть', 'Close'), x, y, width, undefined, undefined, true)
  p.hit('close', x, y, width, 27)
}

function cell(p: Painter, x: number, y: number, source: Icon, action?: string, selected = false) {
  p.ctx.drawImage(icon(source), x + 1, y + 1)
  const s = state(p, x, y, 34, 34, action)
  p.cut(frame + ['', '_Over', '_Down'][s], x, y, 34, 34)
  if (selected) p.cut('Nwindow.item_click', x, y, 34, 34, 'targets')
}

function meter(p: Painter, type: 'Large_MP' | 'Attribute_Earth' | 'Attribute_Dark' | 'Attribute_Fire' | 'Attribute_Water',
  x: number, y: number, width: number, fraction: number) {
  const height = type === 'Large_MP' ? 12 : 7
  for (const [part, w] of [['_bg', width], ['', Math.round(width * fraction)]] as const) {
    if (w < 8) continue
    for (const k of ['Left', 'Center', 'Right'] as const) {
      const strip = p.get('Gauges.Gauge_DF_' + type + part + '_' + k)!
      const dx = k === 'Center' ? 4 : k === 'Right' ? w - 4 : 0
      p.ctx.drawImage(strip, 0, 0, 4, height, x + dx, y, k === 'Center' ? w - 8 : 4, height)
    }
  }
}

function refineSlot(p: Painter, x: number, y: number, kind: 'item' | 'mineral' | 'jemstone', source: Icon, filled: boolean) {
  const s = state(p, x, y, 37, 37, kind)
  p.cut(refine + '_' + kind, x, y, 37, 37, 'chat')
  if (filled) {
    p.ctx.drawImage(icon(source), x + 2, y + 1)
    p.cut(frame + '_Undrag', x + 1, y, 34, 34)
  }
  if (s) p.cut(refine + (s === 1 ? '1' : '2'), x + 1, y - 9, 40, 45, 'chat')
}

function itemEnchant(p: Painter) {
  const complete = p.count('enchant') % 2 !== 0
  inset(p, L + 5, T + 33, 252, 145)
  p.box('RefineryWnd.refinewnd_back_Pattern', L + 9, T + 36, 244, 139, 'chat')
  p.label(complete ? tr('Улучшение завершено', 'Enchantment complete') : tr('Свиток и предмет', 'Scroll and item'),
    L + 131, T + 60, gold, 'center')
  if (complete) {
    cell(p, L + 114, T + 88, 'sword', 'enchant', true)
    p.label('+7', L + 145, T + 118, white, 'right')
  } else {
    // Drop highlights are relative to the item controls, not the background.
    for (const [name, x, y, action] of [['scroll', 75, 88, 'scroll'], ['crystal', 114, 98, 'clover']] as const) {
      const s = state(p, L + x, T + y, 34, 34, action)
      p.cut(slots, L + x - 1, T + y, 36, 36)
      if (p.count(action) % 2 === 0) p.ctx.drawImage(icon(name), L + x + 1, T + y + 1)
      if (s) p.cut(refine + (action === 'scroll' ? '2' : '1'), L + x, T + y - 9, 40, 45, 'chat')
    }
    refineSlot(p, L + 152, T + 88, 'item', 'sword', p.count('item') % 2 === 0)
  }
  const available = !((p.count('scroll') | p.count('item')) % 2)
  p.label(complete ? tr('Оружие +7', 'Weapon +7') : available ? tr('Оружие +6 → +7', 'Weapon +6 → +7') :
    tr('Поместите свиток и оружие', 'Place a scroll and a weapon'), L + 131, T + 158, white, 'center')
  inset(p, L + 5, T + 182, 252, 17)
  meter(p, 'Attribute_Earth', L + 10, T + 187, 242, complete ? 1 : available ? .66 : 0)
  p.button(complete ? tr('Снова', 'Again') : tr('Улучшить', 'Enchant'), L + 3, T + 201, 84, 'enchant',
    available || complete ? undefined : 'disable', true)
  p.button(tr('Авто', 'Auto'), L + 89, T + 201, 84, 'auto', undefined, true)
  close(p, L + 175, T + 201, 84)
}

function slider(p: Painter, x: number, y: number, id: string, title: string, start: number) {
  const level = p.chosen(id, 10, start) + 1
  const s = p.over(x, y, 155, 19) ? p.options.pressed ? 2 : 1 : 0
  p.label(title, x, y - 2)
  p.label(String(level), x + 155, y - 2, gold, 'right')
  p.box('Button.slider_back', x, y, 155, 19, 'chat')
  for (let i = 0; i < 10; i++) {
    p.hit('action', x + i * 15, y, i === 9 ? 20 : 15, 19, id + i)
    p.cut('Button.slider_mark', x + 6 + i * 15, y, 4, 19, 'chat')
  }
  p.cut('Button.slider_cursor' + ['', '_over', '_down'][s], x + (level - 1) * 15, y, 16, 19, 'chat')
}

function autoEnchant(p: Painter) {
  // m_EnchantWndBg @548253; nested panes use the drawer as their anchor.
  inset(p, 9, 9, 167, 94)
  inset(p, 180, 9, 167, 47)
  inset(p, 180, 60, 167, 74)
  inset(p, 9, 107, 167, 27)
  inset(p, 9, 138, 338, 34)
  p.box('Divider.Divider_DF_Ver', 15, 55, 155, 2)
  slider(p, 15, 32, 'blessed', tr('Благословенные свитки', 'Blessed scrolls'), 5)
  slider(p, 15, 79, 'regular', tr('Обычные свитки', 'Regular scrolls'), 2)
  slider(p, 186, 32, 'speed', tr('Скорость заточки', 'Enchant speed'), 7)
  p.cut('ItemEnchantWnd.ScrollInfoBg', 16, 112, 153, 17, 'vitality')
  p.cut('ItemEnchantWnd.BackPattern', 181, 61, 165, 72, 'vitality')
  const active = p.chosen('run', 2)
  p.label(tr('Благ.', 'Blessed'), 20, 125, grey)
  p.label('12', 86, 125, gold, 'right')
  p.label(tr('Обыч.', 'Normal'), 97, 125, grey)
  p.label('34', 164, 125, gold, 'right')
  p.label(active ? tr('Заточка', 'Enchanting') : tr('Автозаточка', 'Auto enchant'), 263, 93, gold, 'center')
  p.label(active ? '+6 → +7' : '+6', 263, 112, white, 'center')
  p.label(tr('Настройка свитков и скорости заточки', 'Scroll levels and enchanting speed'), 178, 159, grey, 'center')
  p.button(tr('Начать', 'Start'), 50, 174, 84, 'run1', active ? 'disable' : undefined, true)
  p.button(tr('Стоп', 'Stop'), 136, 174, 84, 'run0', active ? undefined : 'disable', true)
  close(p, 222, 174, 84)
}

function check(p: Painter, action: string, label: string, x: number) {
  const enabled = p.count(action) % 2 !== 0
  const hover = p.hit('action', x, 350, 106, 13, action)
  p.cut('Control.CheckBox' + (enabled ? '_checked' : ''), x, 350, 12, 12, 'targets')
  p.label(label, x + 17, 360, hover ? gold : white)
  return enabled
}

// ResearchRoot_1_0 @650195: 34px tile plus a 9px gap. The next rows are
// offset by exactly 43px, independently of the 512×256 source allocation.
function skillEnchant(p: Painter) {
  const path = p.chosen('root', 30, 11)
  const route = [tr('Мощность', 'Power'), tr('Время', 'Time'), tr('Стоимость', 'Cost')][Math.floor(path / 10)]!
  const level = path % 10 + 1
  inset(p, 8, 8, 431, 58)
  p.label(tr('Улучшение умений', 'Skill enchantment'), 16, 29, gold, 'left', 12, true)
  p.label(tr('Выберите направление и уровень улучшения.', 'Choose an enchantment route and level.'), 16, 49, grey)
  for (const i of [0, 1]) {
    const x = 8 + 218 * i
    inset(p, x, 89, 213, 100)
    p.label(i ? tr('Результат', 'After enchanting') : tr('Текущее умение', 'Current skill'), x + 7, 85, gold)
    p.cut('ItemWindow.SlotBox_Default', x + 4, 93, 34, 34, 'vitality')
    p.ctx.drawImage(icon('s1086'), x + 5, 94)
    p.label(tr('Ускорение', 'Haste'), x + 46, 109)
    p.label(i ? route + ' +' + level : tr('Уровень 2', 'Level 2'), x + 46, 124, cyan)
    p.label(tr('Повышает скорость атаки.', 'Increases attack speed.'), x + 6, 148, grey)
    if (i) p.label(tr('Шанс успеха: ', 'Success rate: ') + (96 - level * 3) + '%', x + 6, 181, gold)
  }
  p.cut(skill + 'ExpectationSkillArrow', 217, 103, 16, 13)
  p.label(tr('Пути улучшения', 'Enchantment routes'), 15, 207, gold)
  inset(p, 8, 212, 431, 132)
  p.cut(skill + 'ResearchRootSlotBG', 8, 212, 431, 132)
  for (let i = 0; i < 30; i++) {
    const column = i % 10, row = Math.floor(i / 10)
    const x = 13 + column * 43, y = 217 + row * 43
    const blocked = column > 6, current = column === 0 && row === 1
    const hot = !blocked && p.hit('action', x, y, 34, 34, 'root' + i)
    p.cut(skill + 'Icon_Enchant_Number' + (hot ? '_Over' : ''), x, y, 34, 34)
    if (current) p.cut(skill + 'ResearchSkill', x, y, 34, 34)
    p.label('+' + (column + 1), x + 17, y + 21, i === path ? gold : white, 'center', 11, current)
    if (blocked) p.cut('MagicSkillWnd.SkillEnchant_DF_Disable', x, y, 34, 34, 'vitality')
    if (i === path) p.cut('Nwindow.item_click', x, y, 34, 34, 'targets')
  }
  // Arrows touch neighbouring cells. Draw them after the grid, not under
  // the next opaque 34px tile.
  const pathX = 13 + (path % 10) * 43, pathY = 217 + Math.floor(path / 10) * 43
  if (level < 7) {
    p.cut(skill + 'ResearchRoot_Right', pathX + 34, pathY + 9, 8, 16)
    p.cut(skill + 'ResearchRoot_RightArrow', pathX + 42, pathY + 9, 8, 16)
  }
  if (level > 1) {
    p.cut(skill + 'ResearchRoot_Left', pathX - 8, pathY + 9, 8, 16)
    p.cut(skill + 'ResearchRoot_LeftArrow', pathX - 16, pathY + 9, 8, 16)
  }
  if (pathY > 217) p.cut(skill + 'ResearchRoot_UpArrow', pathX + 9, pathY - 16, 16, 16)
  if (pathY < 303) p.cut(skill + 'ResearchRoot_DownArrow', pathX + 9, pathY + 34, 16, 16)
  p.label(tr('Материалы', 'Materials'), 15, 360, gold)
  const safe = check(p, 'safe', tr('Безопасно', 'Safe enchant'), 200)
  const auto = check(p, 'automatic', tr('Автоматически', 'Automatic'), 328)
  inset(p, 8, 367, 431, 44)
  const materials: readonly [Icon, string, string][] = [
    ['spell', tr('Кодекс гигантов', 'Giant’s Codex'), '9 / 1'],
    ['adena', tr('Адена', 'Adena'), '45 000'],
    ['crystal', tr('Кристалл', 'Crystal'), '12 / 3'],
  ]
  for (const [i, [name, title, amount]] of materials.entries()) {
    const x = 13 + i * 142
    p.cut('ItemWindow.SlotBox_Default', x, 372, 34, 34, 'vitality')
    p.ctx.drawImage(icon(name), x + 1, 373)
    p.label(title, x + 42, 385)
    p.label(amount, x + 42, 401, cyan)
  }
  inset(p, 8, 416, 431, 32)
  p.box('Divider.Divider_DF', 222, 420, 2, 24)
  for (const [x, amount] of [[103, '1 425 860'], [321, '2 000 000']] as const) {
    inset(p, x, 423, 111, 18, true)
    p.label(amount, x + 107, 436, white, 'right')
  }
  p.label('SP', 17, 436, grey)
  p.label(tr('Адена', 'Adena'), 234, 436, grey)
  p.ctx.drawImage(sprite('currency'), 0, 0, 18, 13, 300, 426, 18, 13)
  const action = auto ? tr('Начать', 'Start') : safe ? tr('Безопасная заточка', 'Safe enchant') : tr('Улучшить', 'Enchant')
  p.button(action, 205, 452, 150, 'root' + (path + 1), level === 7 ? 'disable' : undefined, true)
  close(p, 356, 452, 84)
}

export function enchant(p: Painter) {
  windowAt(p, 'ItemEnchantWnd', 79, 24, tr('Заточка предметов', 'Item enchantment'), () => itemEnchant(p))
  if (!p.options.hidden.has('ItemEnchantWnd') && !((p.options.actions?.get('ItemEnchantWnd:auto') ?? 0) % 2)) {
    drawer(p, 'ItemEnchantDrawerWnd', 40, 290, () => autoEnchant(p))
  }
  drawer(p, 'MagicSkillDrawerWnd', 413, 32, () => skillEnchant(p))
}

function refinery(p: Painter) {
  inset(p, L + 5, T + 35, 254, 145)
  p.box('RefineryWnd.refinewnd_back_Pattern', L + 9, T + 39, 246, 137, 'chat')
  const sources = [['item', 'staff', 77, 51], ['mineral', 'emerald', 157, 51], ['jemstone', 'crystal', 117, 91]] as const
  const ready = sources.every(([kind]) => p.count(kind) % 2 === 0)
  for (const [kind, name, x, y] of sources)
    refineSlot(p, L + x, T + y, kind, name, p.count(kind) % 2 === 0)
  const done = ready && p.count('refine') % 2 !== 0
  const info = done ? tr('Предмет улучшен', 'Item augmented') :
    ready ? tr('Материалы собраны', 'All materials ready') : tr('Добавьте материалы', 'Add the materials')
  p.label(info, L + 132, T + 159, gold, 'center')
  inset(p, L + 5, T + 185, 254, 37)
  p.label(tr('Самоцветы', 'Gemstones'), L + 13, T + 204)
  p.label('20 / 12', L + 250, T + 204, cyan, 'right')
  meter(p, 'Attribute_Earth', L + 10, T + 210, 244, done ? 1 : ready ? .72 : 0)
  p.button(tr('Улучшить', 'Augment'), L + 10, T + 224, 80, 'refine', ready ? undefined : 'disable', true)
  p.button(tr('Авто', 'Auto'), L + 93, T + 224, 80, 'auto', p.count('auto') % 2 ? 'down' : undefined, true)
  close(p, L + 176, T + 224, 80)
}

function gearGrid(p: Painter, x: number, y: number, h: number) {
  p.cut(slots, x, y, 216, h)
  const selected = p.chosen('gear', gear.length)
  gear.forEach((source, i) => cell(p, x + 1 + i % 6 * 36, y + 1 + Math.floor(i / 6) * 36, source, 'gear' + i, selected === i))
}

function attributeEnchant(p: Painter) {
  const all = p.count('all') % 2 !== 0
  const selected = p.chosen('gear', gear.length)
  const applied = p.count('apply' + selected) % 2 !== 0
  p.label(tr('Камень атрибута', 'Attribute stone'), L + 13, T + 47, gold)
  inset(p, L + 7, T + 51, 240, 49)
  p.label(tr('Камень огня', 'Fire Stone'), L + 15, T + 69)
  p.label('× 12', L + 113, T + 69, cyan)
  p.label('×', L + 15, T + 90, grey)
  p.box('EditBox.EditBox_DF_bg', L + 26, T + 76, 167, 18)
  p.label(all ? '12' : '1', L + 31, T + 89)
  smallButton(p, tr('Все', 'All'), L + 194, T + 73, 51, 'all')
  p.label(applied ? tr('Атрибут добавлен', 'Attribute added') : tr('Выберите предмет', 'Select item'), L + 13, T + 118, gold)
  inset(p, L + 7, T + 122, 240, 225)
  gearGrid(p, L + 11, T + 127, 216)
  p.button(applied ? tr('Снова', 'Again') : tr('Применить', 'Apply'), L + 44, T + 349, 84, 'apply' + selected, undefined, true)
  close(p, L + 127, T + 349, 84)
}

function attributeRemove(p: Painter) {
  p.label(tr('Выберите предмет', 'Select item'), L + 12, T + 47, gold)
  inset(p, L + 6, T + 51, 240, 153)
  gearGrid(p, L + 10, T + 56, 143)
  p.label(tr('Выберите атрибут', 'Select attribute'), L + 12, T + 221, gold)
  inset(p, L + 6, T + 225, 240, 87)
  const choice = p.chosen('type', 3)
  const selected = p.chosen('gear', gear.length)
  const remove = (i: number) => 'remove' + selected + '-' + i
  const types = [
    ['Attribute_Fire', tr('Огонь', 'Fire'), 90],
    ['Attribute_Water', tr('Вода', 'Water'), 60],
    ['Attribute_Dark', tr('Тьма', 'Dark'), 45],
  ] as const
  for (const [i, [type, name, amount]] of types.entries()) {
    const y = T + 227 + 27 * i
    const hot = p.hit('action', L + 8, y, 236, 27, 'type' + i)
    if (hot || choice === i) inset(p, L + 8, y, 236, 27, true)
    p.cut('RadioCtrl.RadioButton_' + (choice === i ? 'Selected' : 'Unselected'), L + 14, y + 7, 12, 12, 'vitality')
    p.label(name, L + 34, y + 15, choice === i ? gold : white)
    const value = p.count(remove(i)) % 2 ? 0 : amount
    p.label(String(value), L + 236, y + 15, white, 'right')
    meter(p, type, L + 33, y + 19, 208, value / 150)
  }
  inset(p, L + 6, T + 317, 240, 26)
  inset(p, L + 143, T + 322, 99, 16, true)
  p.label(tr('Цена удаления', 'Removal cost'), L + 14, T + 336)
  p.label(['45 000', '30 000', '22 500'][choice]!, L + 237, T + 335, white, 'right')
  p.button(p.count(remove(choice)) % 2 ? tr('Вернуть', 'Restore') : tr('Удалить', 'Remove'), L + 44, T + 345, 84, remove(choice), undefined, true)
  close(p, L + 127, T + 345, 84)
}

export function augmentation(p: Painter) {
  windowAt(p, 'RefineryWnd', 25, 138, tr('Аугментация', 'Augmentation'), () => refinery(p))
  windowAt(p, 'AttributeEnchantWnd', 318, 75, tr('Атрибуты', 'Attribute stones'), () => attributeEnchant(p))
  windowAt(p, 'AttributeRemoveWnd', 601, 77, tr('Удаление атрибутов', 'Remove attributes'), () => attributeRemove(p))
}

const recipes: readonly Icon[] = ['sword', 'staff', 'bow', 'dagger', 'helmet', 'armor', 'shield', 'boots', 'ring', 'necklace', 'ear', 'gloves']
const recipeParts: readonly [Icon, string, string, number][] = [
  ['crystal', 'Кристалл', 'Crystal', 36], ['ruby', 'Самоцвет', 'Gemstone', 12],
  ['enchant', 'Заготовка', 'Component', 1], ['emerald', 'Чистый камень', 'Refined stone', 8],
]

function recipeName(index: number) {
  return [
    tr('Меч', 'Sword'), tr('Посох', 'Staff'), tr('Лук', 'Bow'), tr('Кинжал', 'Dagger'),
    tr('Шлем', 'Helmet'), tr('Доспех', 'Armor'), tr('Щит', 'Shield'), tr('Сапоги', 'Boots'),
    tr('Кольцо', 'Ring'), tr('Ожерелье', 'Necklace'), tr('Серьга', 'Earring'), tr('Перчатки', 'Gloves'),
  ][index]!
}

function trash(p: Painter, x: number, y: number) {
  // The drop target is not a delete command. Its drag image is shown only
  // with the pointer down; changing the sample never removes a real item.
  const s = state(p, x, y, 39, 40)
  p.cut('InventoryWnd.inventory_trash' + ['', '_over', '_drag'][s], x, y, 39, 40, 'chat')
}

function recipeBook(p: Painter, selected: number) {
  p.label(tr('Книга рецептов', 'Recipe list'), L + 12, T + 47, gold)
  p.label(recipes.length + ' / 98', L + 244, T + 47, grey, 'right')
  inset(p, L + 6, T + 51, 245, 297)
  // 3x2 uses 37px horizontal pitch and 36px vertical pitch: six cells
  // consume exactly 221×288 texels, not six square 36px crops.
  p.cut('ItemWindow.ItemWindow_DF_SlotBox_3x2', L + 10, T + 56, 221, 288)
  recipes.forEach((source, i) => {
    const x = L + 11 + i % 6 * 37, y = T + 57 + Math.floor(i / 6) * 36
    cell(p, x, y, source, 'recipe' + i, selected === i)
    if (p.over(x, y, 34, 34)) p.tooltip((left, top) =>
      p.label(tr('Рецепт: ', 'Recipe: ') + recipeName(i), left + 9, top + 18, gold), 136, 28)
  })
  inset(p, L + 205, T + 352, 46, 46)
  trash(p, L + 209, T + 356)
}

function recipeHeader(p: Painter, selected: number, tree: boolean) {
  inset(p, L + 6, T + 35, 241, 92)
  if (tree) p.cut(slots, L + 15, T + 43, 36, 36)
  else p.cut('ItemWindow.SlotBox_Default', L + 15, T + 43, 34, 34, 'vitality')
  p.ctx.drawImage(icon(recipes[selected]!), L + (tree ? 17 : 16), T + 44)
  p.label(recipeName(selected), L + 56, T + 54, gold)
  const stats: readonly (readonly [string, string])[] = [
    tree ? [tr('Уровень', 'Level'), '9'] : ['MP', '225'],
    tree ? ['MP', '225'] : [tr('Шанс', 'Chance'), '60%'],
    tree ? [tr('Шанс', 'Chance'), '60%'] : [tr('Итог', 'Yield'), tr('1 шт.', '1 item')],
  ] as const
  stats.forEach(([label, amount], i) => {
    p.label(label, L + 56, T + 73 + 15 * i, grey)
    p.label(':', L + 105, T + 73 + 15 * i, grey)
    p.label(amount, L + 119, T + 73 + 15 * i)
  })
}

function manufacture(p: Painter, selected: number) {
  recipeHeader(p, selected, false)
  const detail = state(p, L + 207, T + 87, 36, 36, 'tree')
  p.cut('Icon.Icon_DF_Recipe' + ['', '_Over', '_Down'][detail], L + 207, T + 87, 36, 36)
  p.label(tr('Компоненты', 'Materials'), L + 15, T + 143, gold)
  p.label('4 / 4', L + 245, T + 143, cyan, 'right')
  inset(p, L + 6, T + 147, 241, 117)
  p.cut(slots, L + 10, T + 152, 216, 108)
  recipeParts.forEach(([name, ru, en, count], i) => {
    const x = L + 11 + i * 36, y = T + 153
    cell(p, x, y, name)
    p.label(String(count), x + 32, y + 31, white, 'right', 10)
    if (p.over(x, y, 34, 34)) p.tooltip((u, v) => p.label(tr(ru, en), u + 8, v + 18, gold), 124, 28)
  })
  const crafted = Math.min(4, p.count('create' + selected))
  inset(p, L + 6, T + 270, 241, 26)
  p.label('MP', L + 13, T + 287)
  meter(p, 'Large_MP', L + 75, T + 277, 166, (1075 - 225 * crafted) / 1250)
  p.label((1075 - 225 * crafted) + ' / 1250', L + 158, T + 287, white, 'center')
  p.label(tr('Результат', 'Result'), L + 15, T + 313, gold)
  inset(p, L + 6, T + 316, 241, 57)
  p.label(tr('Создано', 'Made'), L + 13, T + 335, grey)
  p.label(':', L + 65, T + 335, grey)
  p.label(String(crafted), L + 79, T + 335)
  p.label(crafted ? recipeName(selected) : tr('Материалы собраны', 'All materials ready'), L + 13, T + 354, cyan)
  p.button(tr('Создать', 'Create'), L + 9, T + 375, 80, 'create' + selected, crafted === 4 ? 'disable' : undefined, true)
  p.button(tr('Рецепт', 'Recipe'), L + 88, T + 375, 80, 'tree', undefined, true)
  close(p, L + 167, T + 375, 80)
}

function recipeTree(p: Painter, selected: number) {
  recipeHeader(p, selected, true)
  inset(p, L + 6, T + 133, 241, 255)
  const folded = p.count('fold') % 2 !== 0
  const over = state(p, L + 14, T + 143, 225, 28, 'fold')
  p.cut('QuestWnd.' + (over ? 'questwnd' + (folded ? 'plus' : 'minus') + 'btn_over' :
    'QuestWnd' + (folded ? 'Plus' : 'Minus') + 'Btn'), L + 16, T + 149, 16, 16, 'chat')
  p.label(recipeName(selected), L + 40, T + 161, gold)
  if (!folded) recipeParts.forEach(([name, ru, en, count], i) => {
    const y = T + 178 + i * 48
    const hot = state(p, L + 22, y, 214, 42, 'line' + i)
    if (hot || i === p.chosen('line', 4)) inset(p, L + 22, y, 214, 42, true)
    p.ctx.drawImage(icon(name), L + 28, y + 5)
    p.label(tr(ru, en), L + 69, y + 25)
    p.label('× ' + count, L + 228, y + 25, cyan, 'right')
  })
  close(p, L + 86, T + 390, 83)
}

export function crafting(p: Painter) {
  const selected = p.chosen('recipe', recipes.length, 0, 'RecipeBookWnd')
  windowAt(p, 'RecipeBookWnd', 30, 65, tr('Рецепты', 'Recipes'), () => recipeBook(p, selected))
  windowAt(p, 'RecipeManufactureWnd', 315, 63, tr('Создание предмета', 'Item creation'), () => manufacture(p, selected))
  if (!((p.options.actions?.get('RecipeManufactureWnd:tree') ?? 0) % 2)) {
    windowAt(p, 'RecipeTreeWnd', 598, 56, tr('Состав рецепта', 'Recipe tree'), () => recipeTree(p, selected))
  }
}

function macroData() {
  return [
    [tr('Атака', 'Attack'), 'HIT', '/attack', '/attackforce'],
    [tr('Помощь', 'Assist'), 'AST', '/assist', '/attack'],
    [tr('Лечение', 'Heal'), 'HP', '/target MoonCat', '/useskill ' + tr('Лечение', 'Heal')],
    [tr('Союзник', 'Ally'), 'GO', '/target MoonCat', '/assist'],
    [tr('Ускорение', 'Haste'), 'SPD', '/useskill ' + tr('Ускорение', 'Haste')],
    [tr('Отдых', 'Rest'), 'Zzz', '/sit', '/stand'],
  ] as const
}

function macroList(p: Painter, selected: number) {
  const items = macroData()
  p.label(tr('Список макросов', 'Macro list'), L + 12, T + 47, gold)
  p.label(items.length + ' / 48', L + 244, T + 47, grey, 'right')
  inset(p, L + 6, T + 51, 240, 296)
  p.cut(slots, L + 10, T + 56, 216, 288)
  items.forEach((macro, i) => {
    const x = L + 11 + 36 * i, y = T + 57
    const s = state(p, x, y, 34, 34, 'macro' + i)
    p.cut('MacroWnd.MacroIcon' + (i + 1), x + 1, y + 1, 32, 32, 'vitality')
    p.cut(frame + ['', '_Over', '_Down'][s], x, y, 34, 34)
    if (selected === i) p.cut('Nwindow.item_click', x, y, 34, 34, 'targets')
    if (s) p.tooltip((u, v) => p.label(macro[0], u + 9, v + 18, gold), 120, 28)
  })
  inset(p, L + 161, T + 351, 85, 46)
  const edit = state(p, L + 165, T + 355, 39, 40, 'macro' + (selected % items.length))
  p.cut('MacroWnd.macro_edit' + (edit === 2 ? '_drag' : ''), L + 165, T + 355, 39, 40, 'chat')
  trash(p, L + 204, T + 355)
  smallButton(p, tr('Добавить', 'Add'), L + 5, T + 349, 80, 'macro' + items.length)
  smallButton(p, tr('Справка', 'Help'), L + 5, T + 373, 80, 'help')
  if (p.count('help') % 2) {
    p.box('Windows.Windows_DF_TooltipBG', L + 12, T + 275, 230, 64)
    p.label(tr('Выберите макрос в списке.', 'Select a macro from the list.'), L + 24, T + 299, gold)
    p.label(tr('Кнопка «…» меняет значок.', 'Use “…” to change the icon.'), L + 24, T + 318)
  }
}

function macroEditor(p: Painter, selected: number) {
  const items = macroData()
  const data = items[selected]
  const index = ((selected + p.count('icon')) % items.length) + 1
  p.label(tr('Параметры макроса', 'Macro settings'), L + 12, T + 47, gold)
  inset(p, L + 6, T + 51, 260, 65)
  inset(p, L + 6, T + 122, 260, 237)
  p.cut(slots, L + 12, T + 57, 36, 36)
  p.cut('MacroWnd.MacroIcon' + index, L + 14, T + 58, 32, 32, 'vitality')
  p.label(tr('Имя', 'Name'), L + 68, T + 75)
  p.label(tr('Метка', 'Label'), L + 68, T + 99)
  p.box('EditBox.EditBox_DF_bg', L + 100, T + 62, 155, 18)
  p.box('EditBox.EditBox_DF_bg', L + 126, T + 86, 55, 18)
  p.label(data?.[0] ?? '', L + 105, T + 75)
  p.label(data?.[1] ?? '', L + 131, T + 99, cyan)
  const switchIcon = state(p, L + 13, T + 95, 35, 15, 'icon')
  p.cut('MacroWnd.prevnext' + ['', '_over', '_down'][switchIcon], L + 13, T + 95, 35, 15, 'vitality')
  smallButton(p, tr('Описание', 'Details'), L + 183, T + 82, 74, 'help')
  // areaEdit @620081 is 255×230 with twelve 23px rows, ten visible.
  const top = p.chosen('offset', 3)
  for (let i = 0; i < 10; i++) {
    const y = T + 128 + i * 23
    const n = i + top
    const hot = p.hit('action', L + 33, y, 212, 18, 'line' + n)
    p.label(String(n + 1), L + 27, y + 13, grey, 'right')
    p.box('EditBox.EditBox_DF_bg', L + 33, y, 212, 18)
    if (hot || p.chosen('line', 12) === n) inset(p, L + 33, y, 212, 18, true)
    p.label(data?.[2 + n] ?? '', L + 38, y + 13, hot ? gold : white)
  }
  for (const [direction, delta, y] of [['Up', -1, 126], ['Down', 1, 341]] as const) {
    const offset = Math.min(2, Math.max(0, top + delta))
    const s = state(p, L + 248, T + y, 15, 15, 'offset' + offset)
    p.cut('ShortcutWnd.' + direction + ['', '_over', '_down'][s], L + 248, T + y, 15, 15, 'vitality')
  }
  const thumbY = T + 141 + 25 * top
  p.cut('SCROLLBAR.SliderBarTop', L + 248, thumbY, 15, 8, 'chat')
  p.ctx.drawImage(p.get('SCROLLBAR.SliderBarCenter', 'chat')!, 0, 0, 15, 8, L + 248, thumbY + 8, 15, 134)
  p.cut('SCROLLBAR.SliderBarBottom', L + 248, thumbY + 142, 15, 8, 'chat')
  p.button(tr('Справка', 'Help'), L + 8, T + 361, 84, 'help', undefined, true)
  p.button(tr('Сохранить', 'Save'), L + 94, T + 361, 84, undefined, 'disable', true)
  close(p, L + 180, T + 361, 84)
  if (p.count('help') % 2) {
    p.box('Windows.Windows_DF_TooltipBG', L + 20, T + 202, 233, 67)
    p.label(tr('В макросе до 12 команд.', 'A macro can have up to 12 commands.'), L + 31, T + 227, gold)
    p.label(tr('Каждая команда на новой строке.', 'Use a new line for each command.'), L + 31, T + 246)
  }
}

export function macros(p: Painter) {
  const selected = p.chosen('macro', macroData().length + 1, 0, 'MacroListWnd')
  windowAt(p, 'MacroListWnd', 164, 64, tr('Макросы', 'Macros'), () => macroList(p, selected))
  windowAt(p, 'MacroEditWnd', 447, 69, tr('Редактор макросов', 'Macro editor'), () => macroEditor(p, selected))
}
