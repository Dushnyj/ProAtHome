import { tr } from './i18n.ts'
import { cyan, gold, grey, icon, white, type Icon, type ScenePainter as Painter } from './scene-draw.ts'
import { sprite } from './scene-sprites.ts'
import { grid, scroll, state, tabLine } from './scene-controls.ts'
import { origin, slotStep } from './window-geometry.ts'

const { x: L, y: T } = origin
const group = 'GroupBox.GroupBox_DF'
const field = group + '_Text'
const line = 'GroupBox.GroupBox_df_LineBack'
const highlight = 'ListCtrl.ListCtrl_DF_Highlight'
const title = 'ListCtrl.ListCTRL_DF_Title'
const decoration = 'ListCtrl.ListCTRL_DF_Decoration'
const buttonStates = ['', '_Over', '_Down'] as const

// Client rectangles, not the padded textures in the packages. Each offset
// points at the compact name in Scryde's original layout.bin.
export const commerce = {
  post: { offset: 1114204, width: 460, height: 267 },
  letter: { offset: 1126909, width: 471, height: 397 },
  compose: { offset: 1176792, width: 471, height: 494 },
  contacts: { offset: 1169637, width: 316, height: 500 },
  store: { offset: 1400112, width: 508, height: 435 },
  exchange: { offset: 1744814, width: 253, height: 497 },
  warehouse: { offset: 1811682, width: 507, height: 403 },
} as const

type Shape = typeof commerce[keyof typeof commerce]
const frameWidth = (shape: Shape) => shape.width + 2 * L

function pane(p: Painter, id: string, shape: Shape, name: string, draw: () => void,
  left = Math.floor((900 - frameWidth(shape)) / 2), extra = 0) {
  const width = frameWidth(shape), height = shape.height + T + 7
  p.layer(id, left, Math.floor((550 - height) / 2), width + extra, height, () => {
    p.pane(width, height, name)
    draw()
  })
}

function amount(p: Painter, x: number, y: number, value: number) {
  p.ctx.drawImage(sprite('currency'), 0, 0, 18, 13, x - 21, y + 3, 18, 13)
  p.box(field, x, y, 128, 18)
  p.label(value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','), x + 123, y + 13, white, 'right')
}

function weight(p: Painter, x: number, y: number, width: number) {
  p.ctx.drawImage(sprite('currency'), 18, 0, 18, 13, x - 20, y, 18, 13)
  const path = 'Gauges.Gauge_DF_Large_Weight_bg_'
  p.cut(path + 'Left1', x, y, 4, 13)
  p.ctx.drawImage(p.get(path + 'Center1')!, 0, 0, 4, 13, x + 4, y, width - 8, 13)
  p.cut(path + 'Right1', x + width - 4, y, 4, 13)
  p.label(tr('0,27%', '0.27%'), x + width / 2, y + 10, white, 'center')
}

function sortButton(p: Painter, x: number, y: number) {
  const action = state(p, x, y, 15, 15, 'sort')
  p.cut('InventoryWnd.Inventory_DF_Btn_Align' + ['', '_over', '_down'][action], x, y, 15, 15, 'vitality')
}

// Sample prices and quantities are local to the preview. Use inventory keys
// rather than indices so sorting cannot change what was put up for trade.
const prices = {
  sword: 74000, shield: 22000, helmet: 14000, armor: 53000, legs: 31000, boots: 9200,
  staff: 86000, bow: 79000, dagger: 69000, spear: 85000, gloves: 10200, necklace: 32000,
  ear: 22500, ring: 17000, emerald: 9400, ruby: 9500, crystal: 3100, mana: 8100, potion: 22600,
  shot: 1600, scroll: 6700, enchant: 12500, ress: 2400, spell: 3600, key: 120, gold: 10000,
} satisfies Partial<Record<Icon, number>>
type Item = keyof typeof prices
const items = Object.keys(prices) as Item[]
const supplies: readonly Item[] = ['potion', 'mana', 'ress', 'scroll', 'shot', 'crystal', 'enchant', 'spell',
  'key', 'ruby', 'emerald', 'necklace', 'ear', 'ring', 'bow', 'sword', 'staff', 'spear']
const stacks: Partial<Record<Item, string>> = { mana: '81', potion: '226', shot: '99+', scroll: '14', enchant: '7', ress: '5' }

// Selection in these sample windows only moves an icon between two views
// of one inventory. Keys refer to the item, never its position after sorting.
function selection(p: Painter, id: string, source: readonly Item[], initial: readonly Item[]) {
  const moved = new Set(initial)
  const prefix = id + ':'
  for (const [action] of p.options.actions ?? []) {
    if (!action.startsWith(prefix)) continue
    const key = action.slice(prefix.length)
    if (key === 'empty' || (id === 'store' && key.startsWith('tab'))) moved.clear()
    const [verb, name] = key.split(':')
    const item = source.find(entry => entry === name)
    if (!item) continue
    if (verb === 'put') moved.add(item)
    if (verb === 'take') moved.delete(item)
  }
  return { available: source.filter(i => !moved.has(i)), chosen: [...moved] }
}

function itemGrid(p: Painter, x: number, y: number, columns: number, rows: number,
  ids: readonly Item[], action?: 'put' | 'take') {
  grid(p, x, y, columns, rows)
  const w = columns * slotStep, h = rows * slotStep
  scroll(p, x + w + 1, y, h)
  for (const [i, id] of ids.entries()) {
    const bx = x + (i % columns) * slotStep, by = y + Math.floor(i / columns) * slotStep
    const hover = p.hit('action', bx + 1, by, 34, 34, action ? action + ':' + id : undefined)
    p.ctx.drawImage(icon(id), bx + 2, by + 1)
    if (hover) p.cut('ItemWindow.ItemWindow_DF_Frame' + (action ? p.options.pressed ? '_Down' : '_Over' : '_Undrag'),
      bx + 1, by, 34, 34)
    const n = stacks[id]
    if (n) p.label(n, bx + 32, by + 31, white, 'right', 10)
  }
}

function itemPanel(p: Painter, x: number, y: number, columns: number, rows: number,
  ids: readonly Item[], action?: 'put' | 'take') {
  p.box(group, x - 5, y - 6, columns * slotStep + 27, rows * slotStep + 11)
  itemGrid(p, x, y, columns, rows, ids, action)
}

function accept(p: Painter, x: number, y: number, width: number, gap: number, active: boolean) {
  p.button(tr('Принять', 'Accept'), x, y, width, 'empty', active ? undefined : 'disable', true)
  p.button(tr('Отменить', 'Cancel'), x + width + gap, y, width, 'empty', undefined, true)
}

// WarehouseWnd @1811682. The two 13-column grids are made from 252+216
// native texels, not a single 468px-wide stretch of an item sheet.
export function warehouse(p: Painter) {
  pane(p, 'warehouse', commerce.warehouse, tr('Хранилище', 'Warehouse'), () => {
    const { available, chosen } = selection(p, 'warehouse', items, ['enchant', 'ress', 'crystal'])
    if (p.count('sort') % 2) available.sort()
    const search = p.chosen('search', 2)
    const shown = search ? available.filter(i => i === 'scroll' || i === 'ress' || i === 'enchant') : available
    p.label(tr('Хранилище', 'Warehouse'), L + 14, T + 45, gold)
    p.label('(' + available.length + '/100)', L + 499, T + 45, grey, 'right')
    p.box('EditBox.EditBox_DF_bg', L + 185, T + 32, 120, 16)
    p.hit('action', L + 185, T + 32, 120, 16, 'search1')
    if (search) p.label(tr('Свиток', 'Scroll'), L + 190, T + 44)
    const clear = state(p, L + 308, T + 33, 14, 14, 'search0')
    p.cut('InventoryWnd.ClearBtn' + ['', '_over', '_down'][clear], L + 308, T + 33, 14, 14, 'vitality')
    itemPanel(p, L + 11, T + 56, 13, 5, shown, 'put')
    sortButton(p, L + 481, T + 56)
    p.label(tr('Забрать', 'Withdraw'), L + 14, T + 256, gold)
    p.label('(' + chosen.length + '/26)', L + 499, T + 256, grey, 'right')
    itemPanel(p, L + 11, T + 267, 13, 2, chosen, 'take')
    p.box(group, L + 183, T + 350, 318, 46)
    p.box('Divider.Divider_DF', L + 341, T + 354, 2, 38)
    amount(p, L + 208, T + 356, 0)
    amount(p, L + 367, T + 356, 2000000)
    weight(p, L + 367, T + 378, 128)
    accept(p, L + 7, T + 359, 84, 2, chosen.length > 0)
  })
}

function shop(p: Painter) {
  const tab = p.chosen('tab', 3)
  const list: readonly Item[] = tab === 0 ? supplies : tab === 1 ? items : ['staff', 'legs', 'potion']
  const { available, chosen } = selection(p, 'store', list, tab ? [] : ['potion', 'ress'])
  p.box('tab.Tab_DF_bg', L + 1, T + 31, 506, 368)
  tabLine(p, L + 198, T + 31, 304)
  p.tabs([tr('Купить', 'Buy'), tr('Продать', 'Sell'), tr('Выкупить', 'Buy back')], L + 9, T + 31, 189)
  p.label(tab === 1 ? tr('Инвентарь', 'Inventory') : tr('Товары', 'Goods'), L + 12, T + 71, gold)
  p.label([tr('Покупка', 'Purchase'), tr('Продажа', 'Sale'), tr('Выкуп', 'Buy back')][tab]!, L + 262, T + 71, gold)
  itemPanel(p, L + 12, T + 82, 6, 7, available, 'put')
  itemPanel(p, L + 262, T + 82, 6, 7, chosen, 'take')
  p.cut('ShopWnd.ShopWnd_DF_Arrow', L + 242, T + 190, 21, 33, 'vitality')
  p.box(group, L + 7, T + 344, 493, 48)
  p.box('Divider.Divider_DF', L + 253, T + 349, 2, 38)
  p.label(tr('Адена', 'Adena'), L + 15, T + 364, grey)
  p.label(tr('Вес', 'Weight'), L + 15, T + 382, grey)
  p.label(tr('Плата', 'Price'), L + 261, T + 364, grey)
  amount(p, L + 120, T + 351, 2000000)
  amount(p, L + 366, T + 351, chosen.reduce((v, id) => v + prices[id], 0))
  weight(p, L + 120, T + 373, 128)
  accept(p, L + 168, T + 403, 85, 2, chosen.length > 0)
}

function exchange(p: Painter) {
  const { available, chosen } = selection(p, 'exchange', supplies, ['scroll', 'spell'])
  p.label(tr('На обмен', 'My offer'), L + 12, T + 202, gold)
  p.label('Selene', L + 12, T + 339, cyan)
  weight(p, L + 170, T + 193, 76)
  const move = state(p, L + 132, T + 192, 15, 15, available.length ? 'put:' + available[0] : undefined)
  p.cut('Button.' + ['DownButton', 'downbutton_over', 'downbutton_down'][move], L + 132, T + 192, 15, 15, 'chat')
  // Only a six-column, 216px strip is drawn, with a 16px scroll gutter.
  for (const [y, rows, data, action] of [
    [40, 4, available, 'put'], [213, 3, chosen, 'take'], [350, 3, ['sword', 'armor', 'emerald'], undefined],
  ] as const) {
    p.box(group, L + 6, T + y - 5, 240, rows * slotStep + 9)
    itemGrid(p, L + 10, T + y, 6, rows, data, action)
  }
  accept(p, L + 41, T + 464, 85, 0, chosen.length > 0)
}

export function trade(p: Painter) {
  const left = Math.floor((900 - frameWidth(commerce.store) - 16 - frameWidth(commerce.exchange)) / 2)
  pane(p, 'store', commerce.store, tr('Магазин', 'Shop'), () => shop(p), left)
  pane(p, 'exchange', commerce.exchange, tr('Обмен', 'Trade'), () => exchange(p), left + frameWidth(commerce.store) + 16)
}

// Illustrative contents only. Button faces, table cells, attachment slots,
// checkboxes and both kinds of payment field come from the selected packages.
const names = ['Selene', 'Noctis', 'Astra', 'SilverWing', 'Lyra', 'Kain', 'Nora', 'Altair']
const letters = () => [
  tr('Свитки для похода', 'Scrolls for the journey'), tr('Заказ кузнеца', 'Blacksmith order'),
  tr('Сбор группы', 'Party meeting'), tr('Кристаллы', 'Crystals'),
  tr('Пополнение склада', 'Warehouse delivery'), tr('После осады', 'After the siege'),
  tr('Зелья для арены', 'Potions for the arena'), tr('Награда за охоту', 'Hunting reward'),
]

function headings(p: Painter, x: number, y: number, widths: number[], labels: string[]) {
  let left = x
  for (const [i, width] of widths.entries()) {
    const s = state(p, left, y, width, 19)
    p.box(title + buttonStates[s], left, y, width, 19)
    p.label(labels[i]!, left + Math.floor(width / 2), y + 13, white, 'center')
    left += width
  }
  p.box(decoration, x - 1, y, left - x + 1, 19)
}

function mailList(p: Painter) {
  p.box('tab.Tab_DF_bg', L + 1, T + 31, 458, 234)
  tabLine(p, L + 271, T + 31, 183)
  const sent = p.tabs([tr('Полученные', 'Received Mail'), tr('Отправленные', 'Sent Mail')], L + 9, T + 31, 262)
  const x = L + 7, y = T + 58, prefix = 'page' + sent
  const page = p.chosen(prefix, 2), count = page ? 3 : 8
  p.box(group, x, y, 445, 200)
  // ReceivePostList @1116993 / SendPostList @1125306. Native columns
  // span 442px (the last column includes the list's 1px right guide).
  headings(p, x + 2, y + 1, [20, 30, 124, 205, 63],
    ['', tr('Тип', 'Type'), sent ? tr('Получатель', 'Recipient') : tr('Отправитель', 'Sender'),
      tr('Тема', 'Title'), tr('Срок', 'Validity')])
  const scope = 'check' + sent + page
  const checked = Array<boolean>(count).fill(false)
  for (const [id] of p.options.actions ?? []) {
    const start = 'post:' + scope
    if (!id.startsWith(start)) continue
    const row = id.slice(start.length, -1), on = id.endsWith('1')
    if (row === 'all') checked.fill(on)
    else checked[Number(row)] = on
  }
  const check = (row: string, yy: number, on: boolean) => {
    p.hit('action', x + 4, yy - 1, 16, 15, scope + row + Number(!on))
    p.cut('Control.CheckBox' + (on ? '_checked' : ''), x + 6, yy, 12, 12, 'targets')
  }
  check('all', y + 5, checked.every(Boolean))
  const titles = letters()
  for (let i = 0; i < 8; i++) {
    const top = y + 20 + i * 18
    if (i % 2) p.box(line, x + 2, top, 441, 18)
    if (i >= count) continue
    const index = (i + page * 3 + sent * 2) % titles.length
    const hover = p.hit('action', x + 22, top, 421, 18, 'screen' + (index + 1))
    if (hover || checked[i]) p.box(highlight, x + 2, top, 441, 18)
    check(String(i), top + 4, checked[i]!)
    const safety = index % 3 === 1
    if (safety || index % 3 === 0) p.cut('PostWnd.PostWnd_DF_Icon_' + (safety ? 'SafetyTrade' : 'Accompany'),
      x + 28, top + 3, 18, 12)
    p.label(names[index]!, x + 59, top + 13, index < 3 ? gold : white)
    p.label(titles[index]!, x + 181, top + 13, index < 3 ? white : grey)
    p.label((14 - i - page * 8) + tr(' дн.', ' d'), x + 411, top + 13, grey, 'center')
  }
  p.box('Divider.Divider_DF_GroupBox', x + 1, y + 164, 443, 1)
  for (const [i, key] of ['prev1', 'next1'].entries()) {
    const bx = x + 142 + i * 56, by = y + 176
    const s = state(p, bx, by, 15, 15, prefix + i)
    p.cut('Button.' + key + ['', '_over', '_down'][s], bx, by, 15, 15, 'chat')
  }
  p.label((page + 1) + '/2', x + 177, y + 187, grey, 'center')
  p.button(tr('Удалить', 'Delete'), x + 4, y + 169, 90, scope + 'all0', checked.some(Boolean) ? undefined : 'disable', true)
  p.button(sent ? tr('Отменить все', 'Cancel all') : tr('Получить все', 'Receive all'),
    x + 259, y + 169, 90, scope + 'all0', undefined, true)
  p.button(tr('Отправить', 'Send mail'), L + 358, T + 227, 90, 'screen9', undefined, true)
}

function recipients(p: Painter, x: number, y: number) {
  // PostReceiverListWnd @1169637. The side sheet starts 27px below the
  // parent header; it has no independent large-window decoration.
  const top = y + 27
  p.box('Windows.Windows_DF_Drawer_Bg', x, top, 316, 473)
  p.box('tab.Tab_DF_bg', x + 6, y + 33, 305, 431)
  tabLine(p, x + 233, y + 33, 73)
  const tab = p.chosen('book', 3)
  for (const [i, label] of [tr('Друзья', 'Friends'), tr('Клан', 'Clan'), tr('Контакты', 'Contacts')].entries()) {
    const bx = x + 14 + i * 73
    const hover = p.hit('action', bx, y + 33, 73, 23, 'book' + i)
    p.box('tab.Tab_DF_Tab_' + (tab === i ? 'Selected' : 'Unselected' + (hover ? '_Over' : '')), bx, y + 33, 73, 23)
    p.label(label, bx + 36, y + 48, tab === i ? white : grey, 'center')
  }
  p.box(group + '_2nd', x + 12, top + 33, 292, 32)
  p.label(tr('Выберите получателя', 'Select a recipient'), x + 22, top + 53)
  const h = tab === 2 ? 325 : 361, cols = tab === 2 ? [288] : [202, 51, 35]
  p.box(group, x + 12, top + 69, 292, h)
  headings(p, x + 14, top + 69, cols, [tr('Имя', 'Name'), tr('Класс', 'Class'), tr('Ур.', 'Lv.')])
  for (let i = 0; i < (h - 19) / 18; i++) {
    const yy = top + 88 + 18 * i
    if (i % 2) p.box(line, x + 14, yy, 288, 18)
    if (i >= names.length - tab * 2) continue
    const index = i + tab
    if (p.hit('action', x + 14, yy, 288, 18, 'address' + (index + 2))) p.box(highlight, x + 14, yy, 288, 18)
    p.label(names[index]!, x + 19, yy + 13, i < 3 ? cyan : white)
    if (tab !== 2) {
      p.ctx.drawImage(sprite('role'), x + 234, yy + 1)
      p.label(String(85 - i), x + 284, yy + 13, grey, 'center')
    }
  }
  if (tab === 2) {
    p.box('GroupBox.GroupBox_DF_1st', x + 12, top + 398, 292, 32, 'vitality')
    p.button(tr('Добавить', 'Add'), x + 59, top + 400, 96, undefined, undefined, true)
    p.button(tr('Удалить', 'Delete'), x + 161, top + 400, 96, undefined, 'disable', true)
  }
  p.button(tr('Закрыть', 'Close'), x + 116, top + 438, 84, 'address0', undefined, true)
}

function letter(p: Painter, compose: boolean, index: number, address: number) {
  const name = names[compose && address >= 2 ? address - 2 : index]!
  const sent = p.chosen('tab', 2)
  const safety = compose ? p.count('safety') % 2 === 1 : index % 3 === 1
  const edit = compose ? 'EditBox.EditBox_DF_bg' : field
  const offset = compose ? 0 : 78
  p.box(group, L + 6, T + 34, 459, 112 + offset)
  p.label(compose || sent ? tr('Кому', 'To') : tr('От кого', 'From'), L + 14, T + 53, grey)
  p.box(edit, L + 52, T + 40, 194, 17)
  p.label(name, L + 57, T + 53)
  p.label(tr('Тип', 'Type'), L + 272, T + 53, grey)
  p.box(edit, L + 315, T + 40, 144, 17)
  p.label(safety ? tr('С оплатой', 'Payment request') : tr('Обычное', 'Regular'), L + 320, T + 53, white)
  if (compose) {
    const book = state(p, L + 230, T + 41, 15, 15, address === 1 ? 'address0' : 'address1')
    p.cut('PostWnd.PostWnd_DF_Btn_List' + buttonStates[book], L + 230, T + 41, 15, 15)
    const type = state(p, L + 315, T + 40, 144, 17, 'safety')
    p.put('Combobox.Combobox_DF_Btn' + buttonStates[type], L + 443, T + 40)
  }
  p.label(tr('Тема', 'Title'), L + 14, T + 75, grey)
  p.box(edit, L + 52, T + 62, 407, 17)
  p.label(letters()[index]!, L + 57, T + 75)
  p.box(field, L + 12, T + 84, 447, 56 + offset)
  p.label(tr('Привет, ', 'Hello, ') + (compose || sent ? name : 'MoonCat') + '!', L + 18, T + 103)
  p.label(tr('Встречаемся у западных ворот Гирана.', 'Meet at the west gate of Giran.'), L + 18, T + 120)
  const attachments: Item[] = ['potion', 'ress', 'scroll']
  const { available, chosen } = compose ? selection(p, 'post', supplies, attachments) :
    { available: [], chosen: index % 3 === 2 ? [] : attachments }
  p.label(tr('Вложения', 'Attachments'), L + 14, T + 161 + offset, gold)
  p.label('(' + chosen.length + '/24)', L + 463, T + 161 + offset, grey, 'right')
  itemPanel(p, L + 11, T + 172 + offset, 12, 2, chosen, compose ? 'take' : undefined)
  if (compose) {
    p.label(tr('Инвентарь', 'Inventory'), L + 14, T + 264, gold)
    if (p.count('sort') % 2) available.reverse()
    itemPanel(p, L + 11, T + 275, 12, 4, available, 'put')
    sortButton(p, L + 445, T + 275)
  }
  const footer = T + (compose ? 430 : 333)
  p.box(group, L + 6, footer, 459, 30)
  p.box('Divider.Divider_DF', L + 235, footer + 4, 2, 22)
  p.label(compose ? tr('Плата', 'Fee') : tr('Вес', 'Weight'), L + 14, footer + 18, grey)
  if (compose) amount(p, L + 102, footer + 6, 100 + chosen.length * 100)
  else weight(p, L + 102, footer + 9, 128)
  p.label(tr('Оплата', 'Payment'), L + 244, footer + 18, grey)
  amount(p, L + 331, footer + 6, safety ? 12500 : 0)
  if (compose) p.button(tr('Отправить', 'Send'), L + 194, T + 462, 84, 'screen0', undefined, true)
  else {
    p.button(tr('В контакты', 'Add Contact'), L + 4, T + 365, 84, undefined, undefined, true)
    p.button(sent ? tr('Отменить', 'Cancel') : tr('Получить', 'Receive'), L + 194, T + 365, 84, 'screen0', chosen.length ? undefined : 'disable', true)
    p.button(tr('Ответить', 'Reply'), L + 383, T + 365, 84, 'screen10', undefined, true)
  }
}

export function mail(p: Painter) {
  const screen = p.chosen('screen', 11, 0, 'post')
  const compose = screen >= 9
  const address = p.chosen('address', 2 + names.length, 0, 'post')
  const shape = compose ? commerce.compose : screen ? commerce.letter : commerce.post
  const extra = compose && address === 1 ? commerce.contacts.width : 0
  const caption = compose ? tr('Отправить', 'Send mail') : !screen ? tr('Почтовый ящик', 'Mailbox') :
    p.chosen('tab', 2, 0, 'post') ? tr('Отправленные', 'Sent Mail') : tr('Полученные', 'Received Mail')
  const width = frameWidth(shape)
  pane(p, 'post', shape, caption, () => {
    if (!screen) return mailList(p)
    // Closing a child returns to the list; it must not dismiss the entire mailbox.
    p.hit('action', width - 28, 15, 22, 21, 'screen0')
    const index = screen === 9 ? 0 : Math.max(0, p.chosen('screen', 9) - 1)
    letter(p, compose, index, address)
    if (extra) recipients(p, width - 8, T)
  }, Math.floor((900 - width - extra) / 2), extra)
}
