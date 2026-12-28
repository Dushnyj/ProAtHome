import { cyan, gold, grey, icon, white, type Icon, type ScenePainter as Painter } from './scene-draw.ts'
import { sprite } from './scene-sprites.ts'
import { scroll, state } from './scene-controls.ts'
import { tr } from './i18n.ts'

// Client rectangles, not the smaller comparison crops from ThemeProof.java.
// Origins are relative to the 990×721 client. Both main windows have an
// independent 64px header at -7. The inventory is a separate left drawer.
export const exchangeLayout = {
  WorldExchangeBuyWnd: [1824577, 990, 721],
  WorldExchangeRegiWnd: [1853207, 990, 721],
  WorldExchangeRegiSubWnd: [1850437, 224, 331],
  GroupsList: [1834867, 958, 468],
  LotsList: [1836334, 958, 468],
  ItemBuyPopUp_Wnd: [1838328, 426, 287],
  RegiTabWnd: [1857823, 962, 510],
  ItemRegi_Wnd: [1859058, 401, 510],
  ExchangeFind_RichList: [1873506, 558, 469],
  ItemHistory_RichList: [1876653, 958, 469],
  Dialog_Wnd: [1877448, 426, 287],
} as const

// RichListCtrl records: header 19, row pitch 45, followed by (system
// string id, width, flags) for each column. Names follow labels.json.
export const exchangeColumns = {
  GroupsList: [70, 424, 111, 139, 214],
  LotsList: [70, 365, 111, 198, 214],
  ExchangeFind_RichList: [228, 160, 170],
  ItemHistory_RichList: [100, 383, 170, 185, 120],
} as const

const we = 'WorldExchangeWnd.WE_'
const group = 'GroupBox.GroupBox_DF_4th'
const line = 'GroupBox.GroupBox_df_LineBack'
const field = we + 'StretchPassword_DF_EditBox'
const list = 'ListCtrl.ListCTRL_DF_'
const center = 495
const fmt = (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const buy = () => tr('Покупка', 'Buy')
const sell = () => tr('Продажа', 'Sell')
const price = () => tr('Цена за 1 шт.', 'Unit price')
const total = () => tr('Общая цена', 'Total')
const type = () => tr('Тип', 'Type')
const product = () => tr('Товар', 'Goods')
const available = () => tr('Имеющиеся адены', 'Your Adena')
const tax = () => tr('Комиссия', 'Fee')
const count = () => tr('Количество', 'Quantity')
const preview = () => tr('Пример сделки. Предметы и адены не расходуются.', 'Preview only. No items or Adena will be spent.')
const balance = 152_680_400

interface Good {
  icon: Icon
  name: string
  category: number
  amount: number
  unit: number
}

// Local sample data only. Stable item indices, not screen positions, carry
// the selection through the sorted list, drawer and confirmation dialog.
function goods(): Good[] {
  return [
    { icon: 'sword', name: tr('Меч Династии', 'Dynasty Sword'), category: 1, amount: 1, unit: 17_850_000 },
    { icon: 'armor', name: tr('Доспех Династии', 'Dynasty Breastplate'), category: 2, amount: 1, unit: 12_500_000 },
    { icon: 'enchant', name: tr('Свиток зачарования оружия', 'Scroll: Enchant Weapon'), category: 4, amount: 6, unit: 850_000 },
    { icon: 'ring', name: tr('Кольцо Династии', 'Dynasty Ring'), category: 3, amount: 1, unit: 2_450_000 },
    { icon: 'crystal', name: tr('Кристалл: Ранг S', 'Crystal: S-Grade'), category: 4, amount: 900, unit: 15_800 },
    { icon: 'bow', name: tr('Лук Династии', 'Dynasty Bow'), category: 1, amount: 1, unit: 22_490_000 },
    { icon: 'potion', name: tr('Зелье исцеления', 'Healing Potion'), category: 4, amount: 200, unit: 1_650 },
    { icon: 'shield', name: tr('Щит Династии', 'Dynasty Shield'), category: 2, amount: 1, unit: 3_580_000 },
    { icon: 'necklace', name: tr('Ожерелье Династии', 'Dynasty Necklace'), category: 3, amount: 1, unit: 4_620_000 },
  ]
}

function money(p: Painter, x: number, y: number, width: number, value: number) {
  p.ctx.drawImage(sprite('currency'), 0, 0, 18, 13, x - 21, y + 3, 18, 13)
  p.box(field, x, y, width, 18, 'vitality')
  p.label(fmt(value), x + width - 6, y + 13, white, 'right')
}

function key(p: Painter, text: string, x: number, y: number, w: number, action: string,
  shape: 'normal' | 'small' | 'wide' | 'search' = 'normal') {
  const h = shape === 'small' ? 24 : shape === 'search' ? 31 : 29
  const s = state(p, x, y, w, h, action)
  const name = shape === 'search' ? 'LCoinShopWnd_DF_Button' : shape === 'wide' ? 'Button29' :
    shape === 'small' ? 'Button_DF_Small' : 'Button_DF'
  const suffix = s === 0 && shape === 'wide' ? '_DF' : ['', '_Over', '_Down'][s]
  p.box(we + name + suffix, x, y, w, h, 'vitality')
  p.label(text, x + Math.floor(w / 2), y + Math.floor(h / 2) + 4 + Number(s === 2), s === 1 ? gold : white, 'center')
}

function header(p: Painter, mine: boolean) {
  const title = tr('Всемирная торговля', 'World Trade')
  const [, w, h] = exchangeLayout.WorldExchangeBuyWnd
  p.hit('move', 0, -7, w, 44)
  p.box(we + 'Frame_MainBG', 0, 3, w, h - 3, 'vitality')
  // FrameHeaderBG is a cropped light overlay; the three pieces forming
  // the top edge are horizontally stretched only on their declared rails.
  p.cut(we + 'Frame_BgLight', 0, -7, w, 64, 'vitality')
  const bar = we + 'Frame_DF_Hor_Large_'
  p.box(bar + 'Left', 0, -7, center - 64, 38, 'vitality')
  p.cut(bar + 'Center', center - 64, -7, 128, 38, 'vitality')
  p.box(bar + 'Right', center + 64, -7, center - 64, 38, 'vitality')
  p.label(title, center, 20, white, 'center', 13, true)
  const hot = p.hit('close', 958, 4, 32, 32)
  p.put(we + 'CollectionSystemWnd_CloseBigBtn' + (hot ? p.options.pressed ? '_Down' : '_Over' : ''), 958, 4, 'vitality')
  p.box(group, 7, 40, 976, 674, 'vitality')
  p.cut(we + 'TopImg', 14, 47, 962, 111, 'vitality')
  p.box(group, 14, 157, 962, 40, 'vitality')
  const active = state(p, 810, 87, 160, 35, mine ? 'view0' : 'view1')
  const frame = String((p.options.frame ?? 0) % 29 + 1).padStart(4, '0')
  const texture = (mine ? 'BTNEnchant_' : 'BTNBlueGreen_') + (active === 1 ? 'Over_' + frame : 'Normal')
  p.cut(we + texture, 810, 87, 160, 35, 'vitality')
  p.label(mine ? title : tr('Мои товары', 'My items'), 890, 109 + Number(active === 2), white, 'center', 12, true)
  if (mine) p.label(tr('Мои товары', 'My items'), center, 109, gold, 'center', 16, true)
}

function tab(p: Painter, x: number, y: number, width: number, title: string, pic: string, selected: boolean, action: string) {
  const hover = p.hit('action', x, y, width, 36, action)
  const stem = we + 'Tab_' + (x === 16 ? 'Left' : 'Right')
  p.box(stem + (selected ? '_Selected' : hover ? '_Unselected_Over' : '_Unselected'), x, y, width, 36, 'vitality')
  p.cut(we + 'WorldExchange_' + pic, x + 7, y + 6, 24, 25, 'vitality')
  p.label(title, x + Math.round(width / 2), y + 22, selected ? gold : white, 'center', 12, true)
}

function headings(p: Painter, name: keyof typeof exchangeColumns, labels: string[], x: number, y: number) {
  let left = x
  for (const [i, width] of exchangeColumns[name].entries()) {
    const action = name + i
    const s = state(p, left, y, width, 19, action)
    p.box(list + 'Title' + ['', '_Over', '_Down'][s], left, y, width, 19)
    p.label(labels[i]!, left + Math.floor(width / 2), y + 14, white, 'center')
    left += width
  }
  p.box(list + 'Decoration', x - 1, y, left - x + 2, 19)
}

function row(p: Painter, x: number, y: number, w: number, i: number, action: string) {
  const hover = p.hit('action', x, y, w, 45, action)
  if (i % 2) p.box(line, x, y, w, 45)
  if (hover) p.box('ListCtrl.ListCtrl_DF_Highlight', x, y, w, 45)
}

function shown(p: Painter, item: Good, x: number, y: number) {
  p.cut(we + 'ItemWindow_DF_SlotBox_Default', x, y, 34, 34, 'vitality')
  p.ctx.drawImage(icon(item.icon), x + 1, y + 1)
  p.label(item.name, x + 45, y + 21)
}

// In preview mode the search field chooses a real displayed sample, rather
// than accepting a keyword for a server the editor cannot query.
function market(p: Painter, items: Good[], blocked: boolean) {
  const cat = p.chosen('cat', 5)
  const filter = p.chosen('filter', 3)
  const query = p.chosen('query', items.length + 1)
  const recent = [...(p.options.actions?.keys() ?? [])].reverse()
  const latest = (pattern: RegExp) => recent.find(k => pattern.test(k)) ?? ''
  const view = latest(/^exchange:(view|lots|cat|query|filter|sub|back)/)
  const lot = view.startsWith('exchange:lots') ? items[p.chosen('lots', items.length)] : undefined
  const group = latest(/^exchange:(cat|query|sub|view)/)
  const term = query && group.startsWith('exchange:query') ? items[query - 1] : undefined
  const categories = [tr('Основное', 'Main'), tr('Оружие', 'Weapons'), tr('Доспехи', 'Armor'),
    tr('Бижутерия', 'Jewelry'), tr('Разное', 'Other')]
  const pictures = ['Adena', 'Weapon', 'EquipIcon', 'Jewelry', 'Artefact']
  for (const [i, name] of categories.entries()) {
    tab(p, 16 + i * 191, 159, i === 4 ? 194 : 191, name, pictures[i]!, cat === i, 'cat' + i)
  }

  p.box('GroupBox.GroupBox_DF_4th', 14, 195, 962, 511, 'vitality')
  const sub = p.chosen('sub' + cat + '-', 5)
  const catalog = items.map((item, id) => ({ item, id })).filter(r => !cat || r.item.category === cat)
  const groups = cat === 0 ? categories.slice(1) : catalog.map(r => r.item.name)
  const filtered = !sub ? catalog : catalog.filter((r, i) => (cat ? i + 1 : r.item.category) === sub)
  const results = term ? [{ item: term, id: query - 1 }] : filtered
  if (lot) {
    p.label(categories[cat]! + '   ›   ' + lot.name, 28, 222, gold, 'left', 12, true)
  } else {
    let x = 20
    const names = [tr('Все', 'All'), ...groups]
    for (const [i, text] of names.entries()) {
      const w = i === 0 ? 85 : Math.max(105, Math.ceil(p.ctx.measureText(text).width) + 32)
      const active = !term && sub === i
      const hover = p.hit('action', x, 203, w, 28, 'sub' + cat + '-' + i)
      if (active || hover) p.box(we + 'Button_DF_Small' + (active ? '_Down' : '_Over'), x, 204, w, 25, 'vitality')
      p.label(text, x + Math.floor(w / 2), 221, active ? gold : white, 'center')
      x += w + 3
    }
    p.label(tr('Найдено: ', 'Found: ') + results.length, 962, 222, grey, 'right')
  }
  const filters = [tr('Все товары', 'All items'), sell(), buy()]
  for (const [i, name] of filters.entries()) {
    const x = 261 + i * 125
    const over = p.hit('action', x, 132, 115, 12, 'filter' + i)
    p.cut('RadioCtrl.RadioButton_' + (filter === i ? 'Selected' : 'Unselected'), x, 132, 12, 12, 'vitality')
    p.label(name, x + 17, 143, over || filter === i ? gold : white)
  }
  const columns = lot ? 'LotsList' : 'GroupsList'
  const headers = [type(), product(), lot ? count() : tr('Лоты', 'Lots'),
    lot ? price() : tr('Предметы', 'Items'), lot ? total() : tr('Лучшая цена', 'Best price')]
  headings(p, columns, headers, 16, 237)
  const sorting = latest(new RegExp('^exchange:' + columns + '[0-4]$'))
  const sortedBy = sorting ? Number(sorting.slice(-1)) : 0
  const order = sorting && p.count(columns + sortedBy) % 2 !== 0 ? -1 : 1
  const rows = lot ? offers(lot, filter) : results.map(({ item, id }) => ({
    item, id, n: item.amount * (id + 2), unit: item.unit, demand: filter === 2, lots: id + 2,
  }))
  const sortValue = (r: typeof rows[number]) => [Number(r.demand), r.item.name, lot ? r.n : r.lots,
    lot ? r.unit : r.n, lot ? r.n * r.unit : r.unit][sortedBy]!
  if (sorting) rows.sort((a, b) => {
    const l = sortValue(a), r = sortValue(b)
    return order * (l > r ? 1 : l < r ? -1 : 0)
  })
  if (sorting) {
    const right = exchangeColumns[columns].slice(0, sortedBy + 1).reduce((a, b) => a + b, 16)
    p.cut(we + 'List_Arrow_' + (order > 0 ? 'Up' : 'Down'), right - 16, 237, 12, 16, 'vitality')
  }
  for (const [i, r] of rows.entries()) {
    const y = 256 + i * 45, action = lot ? 'popup' + (r.id + 1) : 'lots' + r.id
    row(p, 16, y, 958, i, action)
    p.label(filters[r.demand ? 2 : 1]!, 51, y + 27, r.demand ? gold : cyan, 'center')
    shown(p, r.item, 94, y + 5)
    p.label(String(lot ? r.n : r.lots), lot ? 507 : 565, y + 27, white, 'center')
    p.label(fmt(lot ? r.unit : r.n), lot ? 731 : 730, y + 27, grey, 'right')
    money(p, 781, y + 13, lot ? 100 : 91, lot ? r.n * r.unit : r.unit)
    key(p, lot ? (r.demand ? tr('Продать', 'Sell') : tr('Купить', 'Buy')) : tr('Лоты', 'Lots'), 890, y + 10, 78, action, 'small')
  }

  p.box('GroupBox.GroupBox_DF_4th', 124, 86, 629, 35, 'vitality')
  for (const [i, name] of ['BackBtn', 'RefreshBtn'].entries()) {
    const x = 126 + i * 41
    const s = state(p, x, 88, 31, 31, i ? 'query0' : 'back')
    p.cut(we + name + ['', '_over', '_down'][s], x, 88, 31, 31, 'vitality')
  }
  p.box('Divider.Divider_DF', 161, 90, 2, 27)
  p.box(field, 202, 91, 429, 25, 'vitality')
  const open = !blocked && recent[0] === 'exchange:suggest'
  p.hit('action', 203, 92, 427, 23, open ? 'hide' : 'suggest')
  p.label(term?.name ?? tr('Выберите предмет для поиска', 'Choose an item to search'), 210, 108, term ? white : grey)
  key(p, tr('Поиск', 'Search'), 635, 88, 116, term ? 'query' + query : 'suggest', 'search')
  if (open) {
    p.box('Combobox.ComboBox_DF_Dropmenu_Bg', 202, 116, 429, 25 + 26 * items.length)
    for (const [i, text] of [tr('Все товары', 'All items'), ...items.map(item => item.name)].entries()) {
      const y = 118 + i * 25
      if (p.hit('action', 205, y, 423, 25, 'query' + i)) p.box('Combobox.combobox_DF_select', 205, y, 423, 25)
      if (i) p.ctx.drawImage(icon(items[i - 1]!.icon), 209, y + 2, 21, 21)
      p.label(text, 238, y + 17)
    }
  }
  return lot
}

function offers(item: Good, filter: number) {
  return Array.from({ length: 9 }, (_, id) => {
    const demand = filter === 2 || !filter && id % 3 === 2
    const unit = Math.round(item.unit * (100 + (demand ? -id : id)) / 100)
    return { item, id, demand, unit, lots: 1, n: Math.max(1, Math.floor(item.amount / (1 + id % 3))) }
  })
}

function quantity(p: Painter, id: string, x: number, y: number, maximum: number, base = 1) {
  const value = p.chosen(id, maximum + 1, base)
  const amount = base === 1
  const label = amount ? count() : price()
  const at = x + 115
  p.label(label, x, y + 16, grey)
  p.box(field, at, y + 3, 168, 18, 'vitality')
  p.label(fmt(value), at + 145, y + 16, white, 'right')
  const s = state(p, at + 152, y + 5, 15, 15, id + (value === maximum ? base : maximum))
  p.cut(we + 'Button_DF_Input' + ['', '_Over', '_Down'][s], at + 152, y + 5, 15, 15, 'vitality')
  for (const [direction, pos, step] of [['Up', 2, 1], ['Down', 12, -1]] as const) {
    const next = value + step * (amount ? 1 : Math.max(1, Math.round(base / 100)))
    const disabled = next < 1 || next > maximum
    const mode = disabled ? 3 : state(p, at + 169, y + pos, 16, 10, id + next)
    p.cut(we + direction + 'BTN' + ['', '_over', '_down', '_disable'][mode], at + 169, y + pos, 16, 10, 'vitality')
  }
  key(p, amount ? tr('Макс.', 'MAX') : tr('Сброс', 'Reset'), x + 301, y, 82, id + (amount ? maximum : base), 'small')
  return value
}

type Bill = { item: Good; amount: number; unit: number; demand: boolean }

function registration(p: Painter, items: Good[], blocked: boolean): Bill {
  const index = p.chosen('pick-', items.length, 2)
  const item = items[index]!
  const demand = !!(p.count('type') % 2)
  const x = 14, y = 196
  p.box(group, x, y, 962, 510, 'vitality')
  p.box(we + 'HeaderTextBg', x + 400, y, 200, 41, 'vitality')
  p.cut(we + 'IconPaper', x + 412, y + 4, 32, 28, 'vitality')
  p.label(tr('Статистика аукциона', 'Auction stats'), x + 445, y + 24, gold)
  key(p, tr('Обновить', 'Refresh'), x + 794, y + 6, 162, 'reload', 'wide')
  headings(p, 'ExchangeFind_RichList', [product(), price(), total()], x + 402, y + 40)
  const offset = p.count('reload') % 3
  const rows = offers(item, demand ? 2 : 1)
  const sortBy = p.chosen('ExchangeFind_RichList', 3, 1)
  if (p.count('ExchangeFind_RichList' + sortBy) % 2) rows.reverse()
  for (const [i, offer] of rows.entries()) {
    const top = y + 59 + 45 * i
    const unit = offer.unit + offset
    row(p, x + 402, top, 558, i, 'unit' + index + '-' + unit)
    shown(p, item, x + 409, top + 5)
    p.label(fmt(unit), x + 776, top + 27, grey, 'right')
    p.label(fmt(offer.n * unit), x + 949, top + 27, gold, 'right')
  }

  p.box(group, x, y, 401, 510, 'vitality')
  p.box(we + 'HeaderTextBg', x, y, 200, 41, 'vitality')
  p.label(tr('Регистрация предметов', 'Item registration'), x + 10, y + 24, gold)
  p.label('3 / 10', x + 393, y + 24, grey, 'right')
  p.box(group, x, y + 40, 401, 89, 'vitality')
  p.cut(we + 'PatternBg', x + 3, y + 43, 395, 83, 'vitality')
  p.cut(we + 'BlessWndMainSlot', x + 178, y + 50, 44, 44, 'vitality')
  p.ctx.drawImage(icon(item.icon), x + 184, y + 56)
  p.label(item.name, x + 200, y + 114, gold, 'center', 12, true)
  p.label(tr('Срок размещения', 'Duration'), x + 385, y + 63, grey, 'right')
  p.cut(we + 'DailyMissionWnd_IconTime', x + 316, y + 69, 12, 12, 'vitality')
  p.label(tr('7 дн.', '7 days'), x + 385, y + 80, white, 'right')
  p.label(tr('Тип сделки', 'Trade type'), x + 10, y + 167, grey)
  const mode = state(p, x + 125, y + 151, 184, 17, 'type')
  p.box(field, x + 125, y + 151, 184, 17, 'vitality')
  p.label(demand ? buy() : sell(), x + 131, y + 164)
  p.cut('Combobox.Combobox_DF_Btn' + ['', '_Over', '_Down'][mode], x + 293, y + 151, 16, 16)
  const n = quantity(p, 'stack' + index + '-', x + 10, y + 175, item.amount)
  const unit = quantity(p, 'unit' + index + '-', x + 10, y + 203, item.unit * 2, item.unit)
  const sum = unit * n
  p.label(total(), x + 10, y + 247, grey)
  money(p, x + 125, y + 234, 184, sum)
  p.box(we + 'ClanWnd_ShadowDivider2', x + 1, y + 273, 399, 8, 'vitality')
  p.label(tr('Налог', 'Tax rate') + '  5%', x + 201, y + 304, gold, 'center')
  p.box(we + 'Window_LineEditor', x - 1, y + 321, 403, 94, 'vitality')
  p.label(tax(), x + 10, y + 358, grey)
  p.label(available(), x + 10, y + 386, grey)
  money(p, x + 125, y + 345, 265, Math.round(sum * .05))
  money(p, x + 125, y + 373, 265, balance)
  key(p, tr('Регистрация', 'Register'), x + 120, y + 435, 160, 'popup10', 'wide')
  const help = state(p, x + 287, y + 442, 15, 15)
  p.cut(we + 'Button_DF_Help' + ['', '_Over', '_Down'][help], x + 287, y + 442, 15, 15, 'vitality')
  if (help && !blocked) p.tooltip((left, top) => p.label(preview(), left + 10, top + 18), 322, 28)
  return { item, amount: n, unit, demand }
}

function drawer(p: Painter, items: Good[]) {
  const x = -226, y = 190
  p.box(we + 'Windows_DF_Drawer_Bg', x, y, 224, 331, 'vitality')
  p.cut(we + 'inventoryWnd_Icon_nomal', x + 8, y + 7, 15, 15, 'vitality')
  p.label(product(), x + 28, y + 20, gold, 'left', 12, true)
  p.box(we + 'Window_LineFrame', x + 8, y + 25, 208, 298, 'vitality')
  p.cut('ItemWindow.ItemWindow_DF_SlotBox', x + 12, y + 30, 185, 288)
  const selected = p.chosen('pick-', items.length, 2)
  for (const [i, item] of items.entries()) {
    const u = x + 13 + i % 5 * 37, v = y + 30 + Math.floor(i / 5) * 36
    const hit = state(p, u, v, 34, 34, 'pick-' + i)
    p.ctx.drawImage(icon(item.icon), u + 1, v + 1)
    if (i === selected || hit)
      p.cut('ItemWindow.ItemWindow_DF_Frame' + (hit === 2 ? '_Down' : '_Over'), u, v, 34, 34)
    if (item.amount > 1) p.label(fmt(item.amount), u + 32, v + 31, white, 'right', 10)
  }
  scroll(p, x + 199, y + 30, 288)
}

function settlements(p: Painter, items: Good[]) {
  // A cancelled or collected sample disappears only from this preview.
  // Refresh restores the initial assortment. Item identifiers survive sorting.
  const initial = [0, 2, 3, 4, 5]
  const removed = new Set<number>()
  for (const action of p.options.actions?.keys() ?? []) {
    if (action === 'exchange:refresh') removed.clear()
    const match = /^exchange:popup3([0-8])$/.exec(action)
    if (match) removed.add(Number(match[1]))
  }
  const consignment = initial.filter(i => !removed.has(i))
  p.box(group, 14, 196, 962, 511, 'vitality')
  p.label(tr('Мои предметы', 'My items') + '   ' + consignment.length + ' / 10', 24, 220, gold)
  key(p, tr('Обновить', 'Refresh'), 808, 202, 162, 'refresh', 'wide')
  headings(p, 'ItemHistory_RichList', [tr('Статус', 'Status'), product(), price(), total(), tr('Осталось', 'Left')], 16, 236)
  const sortBy = p.chosen('ItemHistory_RichList', 5)
  if (p.count('ItemHistory_RichList' + sortBy) % 2) consignment.reverse()
  if (!consignment.length) p.label(tr('Нет зарегистрированных предметов.', 'No items registered.'), center, 441, grey, 'center')
  for (const [i, index] of consignment.entries()) {
    const item = items[index]!
    const y = 255 + i * 45
    const sold = index === 4 || index === 5
    row(p, 16, y, 958, i, 'popup' + (11 + index))
    p.label(sold ? tr('Продано', 'Sold') : tr('В продаже', 'On Sale'), 66, y + 27, sold ? gold : cyan, 'center')
    shown(p, item, 122, y + 5)
    p.label(fmt(item.unit), 654, y + 27, grey, 'right')
    p.label(fmt(item.unit * item.amount), 838, y + 27, white, 'right')
    key(p, sold ? tr('Получить', 'Collect') : tr('Отменить', 'Cancel'), 865, y + 10, 98, 'popup' + (11 + index), 'small')
  }
}

function confirmTrade(p: Painter, bill: Bill, popup: number) {
  const x = 282, y = 229
  const registering = popup === 10
  const amount = registering ? bill.amount : quantityValue(p, popup, bill.amount)
  const sum = bill.unit * amount
  p.box(we + 'Windows_DF_Drawer_Bg', x, y, 426, 287, 'vitality')
  p.label(registering ? tr('Регистрация предметов', 'Item registration') : bill.demand ? sell() : buy(),
    x + 23, y + 22, gold, 'left', 12, true)
  const left = x + 13, top = y + 29
  p.box(group, left, top, 400, 215, 'vitality')
  p.cut('ItemWindow.SlotBox_Default', left + 6, top + 6, 34, 34, 'vitality')
  p.slot(left + 5, top + 5, bill.item.icon)
  p.label(bill.item.name, left + 47, top + 20, gold)
  p.label(count() + ': ' + fmt(amount), left + 47, top + 38)
  for (const dy of [44, registering ? 111 : 139, 178]) p.box('Divider.Divider_DF_Ver', left, top + dy, 401, 2)
  if (registering) {
    p.box(we + 'ClanWnd_ShadowDivider2', left + 1, top + 150, 398, 8, 'vitality')
    p.label((bill.demand ? buy() : sell()) + '   ·   ' + tr('Налог', 'Tax rate') + '  5%', left + 10, top + 170, gold)
  } else quantity(p, 'qty' + popup + '-', left + 10, top + 53, bill.amount)
  const lines = registering ? [56, 84, 123] : [84, 112, 151]
  for (const [i, dy] of lines.entries()) {
    const label = [price(), total(), registering ? tax() : available()][i]!
    const value = [bill.unit, sum, registering ? Math.round(sum * .05) : balance][i]!
    p.label(label, left + 10, top + dy + 13, grey)
    money(p, left + 125, top + dy, 264, value)
  }
  p.label(preview(), left + 10, top + 203, grey)
  p.button(tr('Принять', 'Accept'), x + 86, y + 250, 125, 'popup20')
  p.button(tr('Отменить', 'Cancel'), x + 215, y + 250, 125, 'popup0')
}

function quantityValue(p: Painter, popup: number, max: number) {
  // A different order can reuse a row number with a smaller stack.
  return p.chosen('qty' + popup + '-', max + 1, 1)
}

function message(p: Painter, item: Good, settlement?: number) {
  const x = 286, y = 245
  p.box(we + 'Windows_DF_Drawer_Bg', x, y, 418, 264, 'vitality')
  p.box(group, x + 8, y + 9, 402, 213, 'vitality')
  p.box(group, x + 12, y + 13, 394, 156, 'vitality')
  p.box(we + 'Windowpattern', x + 14, y + 15, 390, 152, 'vitality')
  p.slot(x + 191, y + 53, item.icon)
  p.label(item.name, center, y + 113, gold, 'center', 12, true)
  const caption = settlement === undefined ? tr('Предпросмотр сделки', 'Trade preview') :
    settlement === 4 || settlement === 5 ? tr('Получить оплату?', 'Collect payment?') :
      tr('Отменить продажу указанного предмета?', 'Cancel this sale?')
  p.label(caption, center, y + 135, white, 'center')
  p.label(preview(), center, y + 199, grey, 'center')
  if (settlement !== undefined) {
    p.button(tr('Принять', 'Accept'), x + 81, y + 227, 125, 'popup' + (30 + settlement))
    p.button(tr('Отменить', 'Cancel'), x + 213, y + 227, 125, 'popup0')
  } else p.button('OK', x + 147, y + 227, 125, 'popup0')
}

export function exchange(p: Painter) {
  const items = goods()
  const view = p.chosen('view', 3, 0, 'exchange')
  const mine = view !== 0
  const [, w, h] = exchangeLayout.WorldExchangeBuyWnd
  const inventory = view === 1
  const left = Math.floor((900 - w + (inventory ? 226 : 0)) / 2)
  const top = Math.floor((550 - h) / 2)
  const extra = inventory ? [{ x: -226, y: 190, w: 224, h: 331 }] : []
  p.layer('exchange', left, top, w, h, () => {
    const request = p.chosen('popup', 39)
    const popup = request < 30 ? request : 0
    header(p, mine)
    let selected: Good | undefined
    let bill: Bill | undefined
    if (!mine) {
      selected = market(p, items, !!popup)
      if (selected && popup >= 1 && popup <= 9) {
        const offer = offers(selected, p.chosen('filter', 3))[popup - 1]!
        bill = { ...offer, amount: offer.n }
      }
    } else {
      tab(p, 16, 160, 478, tr('Зарегистрировать предмет', 'Register an Item'), 'ProductIcon', inventory, 'view1')
      tab(p, 494, 160, 480, tr('Взаимные расчёты', 'Settlements'), 'CalculateIcon', !inventory, 'view2')
      if (inventory) {
        drawer(p, items)
        bill = registration(p, items, !!popup)
        selected = bill.item
      } else {
        settlements(p, items)
        selected = items[popup - 11]
      }
    }
    if (!popup || !selected) return
    // Win hit-testing over all underlying controls including the left
    // drawer. Never dispatch a confirmation as a real game operation.
    p.hit('action', 0, -7, w, h + 7)
    if (inventory) p.hit('action', -226, 190, 224, 331)
    p.box('Windows.WindowDisable_Bg', 7, 40, w - 14, h - 48, 'vitality')
    if (bill && popup !== 20) confirmTrade(p, bill, popup)
    else message(p, selected, view === 2 ? popup - 11 : undefined)
  }, extra)
}
