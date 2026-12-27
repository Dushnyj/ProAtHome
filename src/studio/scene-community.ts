import { tr } from './i18n.ts'
import { cyan, gold, grey, icon, white, type Icon, type ScenePainter as Painter } from './scene-draw.ts'
import { state, tabLine } from './scene-windows.ts'
import { rail } from './scene-game.ts'
import { origin } from './window-geometry.ts'
import { boardHome, boardNavigation, boardTabs } from './scene-board.ts'

// XDAT supplies the board shell and its BBS HtmlViewer, not the server's
// markup. All sample destinations, prices, task progress and profile changes
// are transient canvas state. There is no navigation to a real game service.
export const communityLayout = {
  BoardWnd: [157804, 784, 578],
  ScrydeServicesDrawerWnd: [1382487, 180, 158],
  ScrydeServicesWnd: [1386998, 196, 26],
} as const

const { x: L, y: T } = origin
const regular = ['', '_Over', '_Down'] as const
const lower = ['', '_over', '_down'] as const
const menu = 'Button.Button29_DF'
const colors = ['Color.BlueButton_DF', 'Color.RedButton_DF', menu, menu, menu, menu, 'Color.GreenButton_DF', 'GoldButton.GoldButton_DF']

function action(p: Painter, name: string, text: string, x: number, y: number, w: number,
  id: string, active = false, indent = 0) {
  const h = name.startsWith('Button.') ? 29 : 31
  const s = state(p, x, y, w, h, id)
  const suffix = name.startsWith('GoldButton.') ? lower : regular
  p.box(name + suffix[s || Number(active)], x, y, w, h, 'community')
  p.label(text, x + Math.floor((w + indent) / 2), y + Math.floor(h / 2) + 4 + Number(s === 2),
    active || s ? gold : white, 'center', 11, active)
}

function serviceIcon(p: Painter, key: string, x: number, y: number) {
  p.cut('CB_Icons.cb_service_' + key, x, y, 32, 32, 'community')
}
// Native string IDs 5021, 5142, 5140, 5141, 5145, 5144, 5614 and 5139.
function serviceNames() {
  return [
    tr('Личный Кабинет', 'Personal Area'), tr('Поиск Группы', 'Party Matching'),
    tr('Мастер Атрибутов', 'Attribute Master'), tr('Аугментация', 'Augmentation'),
    tr('Саб-классы', 'Subclasses'), tr('Калькулятор', 'Calculator'),
    tr('Профили Панелей', 'Panel Profiles'), tr('Панель Управления', 'Control Panel'),
  ]
}

function section(p: Painter, x: number, y: number, w: number, title: string) {
  p.box('frame.cb_divider', x, y + 22, w, 4, 'community')
  p.label(title, x + Math.floor(w / 2), y + 15, gold, 'center', 13, true)
}

function boardShell(p: Painter, title: string, tabs: string[], selected: number, select: (i: number) => string) {
  const [, cw, ch] = communityLayout.BoardWnd
  const w = cw + L * 2, h = ch + T + 7
  p.pane(w, h, title, true, true, 'darker')
  // TabCtrlGeneral @158422 is 468×23. TabTex1/2 bridge the two 8px gaps
  // in the six-tab row; TabTex3 runs to the right edge of the client.
  p.box('tab.Tab_DF_bg', L, T + 31, cw, 546)
  tabLine(p, L + 474, T + 31, 306)
  if (tabs.length === 6) for (const x of [158, 392]) tabLine(p, L + x, T + 31, 8)
  for (const [i, text] of tabs.entries()) {
    // Six 76px faces with 6px gaps after the second and fifth tab.
    const width = tabs.length === 6 ? 76 : 468 / tabs.length
    const gap = tabs.length === 6 ? 6 * (Number(i >= 2) + Number(i >= 5)) : 0
    const x = L + 7 + i * width + gap
    const hot = p.hit('action', x, T + 31, width, 23, select(i))
    if (i === 5 && selected !== i) {
      // TabCtrlFlashed uses a 76×23 crop, NOT a stretched 128×32 tab.
      const frame = hot ? '01_over' : p.options.frame === undefined || Math.floor(p.options.frame / 5) % 2 === 0 ? '02' : '01'
      p.cut('Tab.NewsTab_anim' + frame, x, T + 31, width, 23, 'vitality')
    } else {
      const path = selected === i ? 'Selected' : 'Unselected' + (hot ? '_Over' : '')
      p.box('tab.Tab_DF_Tab_' + path, x, T + 31, width, 23)
    }
    p.label(text, x + width / 2, T + 46, selected === i || tabs.length === 6 ? white : grey, 'center')
  }
  // HtmlViewer @158261 = (4,57), 776×515. Keep the HTML sample within it.
  // The BBS page is translucent; the group box belongs to Achievements only.
  if (tabs.length !== 6) p.box('GroupBox.GroupBox_DF', L + 4, T + 57, 776, 515)
}

const goods: readonly Icon[] = ['enchant', 'ruby', 'armor', 's0280', 'potion', 'scroll', 'spell', 'gold']
const stock: readonly (readonly Icon[])[] = [
  ['enchant', 'crystal', 'spell', 'emerald', 'ruby', 'scroll'],
  ['ruby', 'emerald', 'ring', 'necklace', 'ear', 'crystal'],
  ['armor', 'shield', 'helmet', 'legs', 'boots', 'gloves', 'sword', 'bow'],
  ['s0280', 's0343', 'potion', 'shot', 'ress', 'mana'],
  ['potion', 'mana', 'shot', 'ress', 'scroll', 'enchant'],
  ['scroll', 'spell', 'key', 'crystal', 'emerald', 'ruby'],
  ['spell', 'scroll', 'ress', 'key', 'enchant', 'adena'],
  ['gold', 'ruby', 'ring', 'necklace', 'staff', 'sword'],
]
const categories = () => [
  tr('Усиление', 'Enhancement'), tr('Драгоценности', 'Jewels'), tr('Экипировка', 'Equipment'), tr('Питомцы', 'Pets'),
  tr('Расходные', 'Supplies'), tr('Квестовые', 'Quest items'), tr('Задания', 'Missions'), tr('Магазин событий', 'Event shop'),
]

function shop(p: Painter) {
  section(p, 204, 88, 547, tr('Игровой магазин', 'Game shop'))
  const selected = p.chosen('category', 8)
  const labels = categories()
  for (const [i, name] of labels.entries()) {
    const x = 214 + (i % 2) * 274, y = 131 + Math.floor(i / 2) * 47
    p.slot(x, y, goods[i])
    action(p, colors[i]!, name, x + 43, y + 3, 202, 'category' + i, selected === i)
  }

  p.box('frame.GroupDeco_DF', 203, 330, 549, 217, 'community')
  section(p, 222, 348, 511, labels[selected]!)
  const step = ((p.count('next') - p.count('prev')) % 3 + 3) % 3
  for (let i = 0; i < 6; i++) {
    const x = 254 + 82 * i
    const row = stock[selected]!
    const item = (i + step * 2) % row.length
    const hover = p.slot(x, 399, row[item])
    const price = (step * 6 + i + 1) * 15
    p.label(price.toString(), x + 18, 455, gold, 'center')
    if (hover) p.tooltip((left, top) => {
      p.label(labels[selected]!, left + 10, top + 18, gold)
      p.label(tr('Цена: ', 'Price: ') + price, left + 10, top + 36)
    }, 149, 46)
  }
  for (const [i, dir] of ['left', 'right'].entries()) {
    const x = 401 + i * 120
    const press = state(p, x, 485, 32, 32, i ? 'next' : 'prev')
    p.put('Arrow.btn_arrow_' + dir + '_new' + lower[press], x, 485, 'community')
  }
  p.label((step + 1) + ' / 3', 477, 505, grey, 'center')
}

const servicesList = () => [
  ['change_class', tr('Смена класса', 'Class change')], ['char_name', tr('Имя персонажа', 'Character name')],
  ['clan_name', tr('Название клана', 'Clan name')], ['clan_penalty', tr('Штраф клана', 'Clan penalty')],
  ['clan_slots', tr('Места в клане', 'Clan slots')], ['clan_warehouse', tr('Склад клана', 'Clan warehouse')],
  ['clean_pk', tr('Снять карму', 'Clear karma')], ['color', tr('Цвет имени', 'Name color')],
  ['down_lvl', tr('Снижение уровня', 'Level reduction')], ['inv_slots', tr('Инвентарь', 'Inventory')],
  ['nobless', tr('Дворянство', 'Noblesse')], ['reputation', tr('Репутация', 'Reputation')],
  ['sex_change', tr('Смена пола', 'Gender change')], ['windows', tr('Игровые окна', 'Game windows')],
  ['PA', tr('Премиум', 'Premium')], ['PA_Buff', tr('Премиум-бафф', 'Premium buffs')],
] as const

function serviceGrid(p: Painter, x: number, y: number) {
  const selected = p.chosen('detail', 16)
  const list = servicesList()
  for (const [i, [key, name]] of list.entries()) {
    const left = x + i % 2 * 255, top = y + Math.floor(i / 2) * 40
    serviceIcon(p, key, left, top)
    action(p, menu, name, left + 39, top + 1, 200, 'detail' + i, i === selected)
  }
  p.box('frame.cb_divider', x, y + 325, 496, 4, 'community')
  p.label(list[selected]![1], x + 248, y + 351, gold, 'center')
}

const skills: readonly Icon[] = ['s1086', 's1040', 's1085', 's1077', 's1036', 's1068', 's1059', 's1087',
  's1359', 's1342', 's1083', 's0466', 's0364', 's0343', 's0369', 's1395']

function profiles(p: Painter, x: number, y: number) {
  const tab = p.chosen('profile', 3)
  for (let i = 0; i < 3; i++) {
    const left = x + 186 + i * 42
    const active = state(p, left, y, 32, 32, 'profile' + i)
    const suffix = active === 2 ? '_down' : tab === i ? '_selected' : active ? '_over' : ''
    p.put('SubTab.SubTabButton_' + 'ABC'[i] + suffix, left, y, 'tabs')
  }
  const names = [tr('Воин', 'Fighter'), tr('Маг', 'Mystic'), tr('Поддержка', 'Support')]
  section(p, x + 23, y + 49, 446, names[tab]!)
  const order = tab * 5
  for (let i = 0; i < 12; i++) p.slot(x + 31 + 36 * i, y + 96, skills[(i + order) % skills.length])
  for (const [i, title] of [tr('Основной профиль', 'Main profile'), tr('Профиль группы', 'Party profile'),
    tr('Профиль питомца', 'Pet profile')].entries()) {
    const top = y + 164 + i * 48
    p.box('frame.cb_frame', x + 31, top, 430, 42, 'community')
    p.label(title, x + 49, top + 25)
    for (let j = 0; j < 5; j++) p.ctx.drawImage(icon(skills[(order + j + 2 * i) % skills.length]!), x + 277 + j * 36, top + 5)
  }
}

// Traces in ThemeProof.board give the names and material families, not
// HTML item coordinates. Render representative local rows, never server HTML.
function directory(p: Painter, key: number, x: number, y: number, width: number) {
  const members = ['MoonCat', 'Astra', 'Noctis', 'Selene', 'Kai', 'SilverWing', 'Lyra', 'Altair']
  const places = [tr('Гиран', 'Giran'), tr('Аден', 'Aden'), tr('Орен', 'Oren'), tr('Дион', 'Dion'),
    tr('Глудио', 'Gludio'), tr('Хейн', 'Heine'), tr('Годдард', 'Goddard'), tr('Руна', 'Rune')]
  const classes = [tr('Паладин', 'Paladin'), tr('Гладиатор', 'Gladiator'), tr('Следопыт', 'Plains Walker'),
    tr('Чародей', 'Wizard'), tr('Певец заклинаний', 'Spellsinger'), tr('Епископ', 'Bishop')]
  const quests = [tr('Путь воина', 'Path of the Warrior'), tr('Сокровища башни', 'Tower treasures'),
    tr('Поиски реликвий', 'Lost relics'), tr('В поисках мастера', 'In search of a master'),
    tr('Охота в Долине', 'Hunting in the Valley'), tr('Тайны катакомб', 'Secrets of the Catacombs')]
  const news = [tr('События недели', 'Weekly events'), tr('Турнир кланов', 'Clan tournament'),
    tr('Награды за вход', 'Daily rewards'), tr('Открытие Олимпиады', 'Olympiad opening')]
  const names = key === 4 ? classes : key === 1 || key === 7 ? places : key === 6 ? quests : key === 10 ? news : members
  const head = key === 4 ? tr('Класс', 'Class') : names === places ? tr('Город', 'Town') :
    names === members ? tr('Персонаж', 'Character') : tr('Название', 'Name')
  const prefix = 'row-' + key + '-'
  const selected = p.chosen(prefix, names.length)
  p.box('ListCtrl.ListCTRL_DF_Title', x, y, width, 19)
  p.label(head, x + 17, y + 14)
  if (names !== news) p.label(key === 5 ? tr('Очки', 'Points') : tr('Уровень', 'Level'), x + width - 122, y + 14, white, 'right')
  for (const [i, name] of names.entries()) {
    const top = y + 20 + i * 39
    if (i % 2) p.box('GroupBox.GroupBox_df_LineBack', x, top, width, 39)
    const hot = p.hit('action', x, top, width, 39, prefix + i)
    if (selected === i || hot) p.box('ListCtrl.ListCtrl_DF_Highlight', x, top, width, 39)
    p.slot(x + 4, top + 1, names === places ? 'scroll' : names === news ? 'spell' : skills[i])
    p.label(name, x + 49, top + 23, selected === i ? gold : white)
    if (names !== news) p.label(String(key === 5 ? 1540 - i * 113 : 85 - i), x + width - 122, top + 23, grey, 'right')
    if (key === 9) {
      for (const [j, type] of ['Mail', 'Add', 'Delete'].entries()) {
        const xx = x + width - 76 + j * 23
        const s = state(p, xx, top + 11, 16, 16, prefix + i)
        p.put('Cb_friends.Button_DF_Friend' + type + lower[s], xx, top + 11, 'community')
      }
    } else action(p, 'Color.BlueButton_DF', tr('Подробнее', 'Details'), x + width - 98, top + 4, 90, prefix + i, selected === i)
  }
  p.box('frame.GroupDeco_DF', x, y + 338, width, 42, 'community')
  const description = names === places ? tr('Место назначения', 'Destination') : names === members ?
    tr('Персонаж', 'Character') : head
  p.label(description + ': ' + names[selected]!, x + Math.floor(width / 2), y + 363, gold, 'center', 12, true)
}

export function community(p: Painter) {
  p.layer('community', 50, -22, 800, 595, () => {
    const tabs = boardTabs()
    const nav = boardNavigation()
    const page = p.chosen('page', nav.length + tabs.length - 1)
    const tab = page < nav.length ? 0 : page - nav.length + 1
    const title = page === 0 ? tr('Главная Страница', 'Home Page') : tab ? tabs[tab]! : nav[page]!.text
    boardShell(p, title, tabs, tab, i => 'page' + (i ? nav.length + i - 1 : 0))
    boardHome(p, title, nav, page)
    if (page === 0) return
    const destination = tab ? tab + 5 : nav[page]!.destination
    if (destination === 'shop') return shop(p)
    section(p, 204, 88, 547, title)
    if (destination === 'buffs') profiles(p, 231, 154)
    else if (destination === 'services') serviceGrid(p, 231, 148)
    else directory(p, destination, 204, 133, 547)
  })
}

function serviceKey(p: Painter, index: number, x: number, y: number, selected: number) {
  const s = state(p, x, y, 180, 22, 'service' + index)
  p.box('ScrydeServicesWnd.HtmlWnd_BTN01' + lower[s], x, y, 180, 22, 'vitality')
  if (selected === index || s === 1) p.cut('ScrydeServicesWnd.ServiceBtnGlow', x, y - 2, 180, 26, 'vitality')
  p.label(serviceNames()[index]!, x + 90, y + 15 + Number(s === 2), selected === index ? gold : white, 'center')
}

function serviceDrawer(p: Painter, x: number, y: number, selected: number, overview: boolean) {
  const collapsed = ((p.options.actions?.get('services:collapse') ?? 0) % 2 === 0) === overview
  // Main button @1388085 is NOT the eighth child of the drawer. It belongs
  // to a separate short window, with a 16px rail to the left of the face.
  const [, w, h] = communityLayout.ScrydeServicesWnd
  const [, dw, dh] = communityLayout.ScrydeServicesDrawerWnd
  p.layer('services', x, y - (collapsed ? 0 : dh), w, h + (collapsed ? 0 : dh), () => {
    const top = collapsed ? 0 : dh
    p.hit('move', 0, top, w, h)
    rail(p, 0, top, h)
    p.box('Windows.Windows_DF_Small_Vertical_Bg', 15, top - 2, w - 14, h + 4)
    if (!collapsed) {
      p.box('Windows.Windows_DF_Fixed_Bg', 16, 0, dw, dh, 'vitality')
      // On the HUD the current service occupies the main bar. Offer each
      // other service once, including Control Panel, in the seven-row drawer.
      for (let i = 0; i < 7; i++) serviceKey(p, overview && i >= selected ? i + 1 : i, 16, 2 + i * 22, selected)
    }
    const s = state(p, 1, top + 2, 14, 14, 'collapse')
    p.cut('ShortcutWnd.shortcut_' + (collapsed ? 'expand' : 'minimize') + lower[s], 1, top + 2, 14, 14, 'chat')
    if (overview) {
      const hover = state(p, 16, top + 2, 180, 22, 'collapse')
      p.box('ScrydeServicesWnd.HtmlWnd_BTN01' + lower[hover], 16, top + 2, 180, 22, 'vitality')
      p.label(serviceNames()[selected]!, 106, top + 17 + Number(hover === 2), hover ? gold : white, 'center')
    } else serviceKey(p, 7, 16, top + 2, selected)
  })
}

export function servicesBar(p: Painter, x: number, y: number) {
  serviceDrawer(p, x, y, p.chosen('service', 8, 1, 'services'), true)
}

export function services(p: Painter) {
  const selected = p.chosen('service', 8, 0, 'services')
  serviceDrawer(p, 55, 341, selected, false)
  // The target area is an illustrative server HTML response, not a second
  // copy of the drawer. Only the two rectangles above are defined by XDAT.
  p.layer('service-page', 273, 61, 570, 428, () => {
    p.hit('move', 0, 0, 570, 40)
    p.box('frame.Windows_DF_Drawer_Bg', 0, 0, 570, 428, 'community')
    p.box('frame.Attend_BgPattern', 3, 3, 564, 422, 'community')
    section(p, 28, 12, 514, serviceNames()[selected]!)
    if (selected === 0) serviceGrid(p, 37, 51)
    else if (selected === 7) {
      // The settings below are an HTML control sample, not the live options.
      const list = [tr('Автоподбор адены', 'Auto-loot adena'), tr('Автоподбор трав', 'Auto-loot herbs'),
        tr('Эффекты усилений', 'Buff effects'), tr('Анимации зелий', 'Potion animations'),
        tr('Флаги стран', 'Country flags'), tr('Отображать плащи', 'Show cloaks'),
        tr('Показывать питомцев', 'Show pets'), tr('Вид оружия', 'Weapon skins')]
      const settings = ['adena_autoloot', 'herbs_autoloot', 'buff_animations', 'potion_animations',
        'show_country_flags', 'show_cloaks', 'show_pets', 'show_weapon_skins']
      for (const [i, name] of list.entries()) {
        const x = 35 + i % 2 * 255, y = 72 + Math.floor(i / 2) * 70
        p.box('frame.cb_frame', x, y, 244, 56, 'community')
        p.cut('CB_CFG.' + settings[i], x + 12, y + 12, 32, 32, 'community')
        const key = 'control-' + i
        const hot = p.hit('action', x + 53, y + 15, 179, 28, key)
        const checked = p.count(key) % 2 === i % 2
        p.cut('Control.CheckBox' + (checked ? '_checked' : ''), x + 55, y + 22, 12, 12, 'targets')
        p.label(name, x + 73, y + 33, hot ? white : grey)
      }
    } else if (selected === 1) directory(p, 8, 30, 43, 510)
    else if (selected === 4) directory(p, 4, 30, 43, 510)
    else {
      const equipment: readonly Icon[] = ['sword', 'shield', 'armor', 'staff', 'helmet', 'dagger', 'ear', 'bow']
      const pick = p.chosen('equip', equipment.length)
      if (selected === 6) return profiles(p, 39, 68)
      section(p, 49, 62, 472, tr('Экипировка', 'Equipment'))
      for (let i = 0; i < equipment.length; i++) {
        const x = 70 + 56 * i
        p.slot(x, 109, equipment[i])
        if (p.hit('action', x, 109, 36, 36, 'equip' + i) || i === pick) p.put('Achiv.Done16', x + 24, 132, 'community')
      }
      const results = [tr('Атака огнём', 'Fire attack'), tr('Физ. Атк.', 'P. Atk.'), tr('Стоимость', 'Cost')]
      const result = selected === 2 ? 0 : selected === 3 ? 1 : 2
      p.box('frame.GroupDeco_DF', 47, 182, 476, 177, 'community')
      p.slot(266, 211, equipment[pick])
      p.label(results[result]!, 285, 280, grey, 'center')
      p.label(['+' + String(30 + 15 * pick), '+' + String(5 + pick), (pick + 1) * 5000 + ' ' + tr('аден', 'adena')][result]!,
        285, 314, gold, 'center', 15, true)
    }
  })
}

function check(p: Painter, x: number, y: number, key: string, title: string) {
  const checked = !!(p.count(key) % 2)
  const hot = p.hit('action', x, y - 2, 162, 18, key)
  const name = 'CheckBox' + (checked ? '_checked' : '')
  if (hot) p.cut('Achiv.' + name + '_Over', x, y, 12, 12, 'community')
  else p.cut('Control.' + name, x, y, 12, 12, 'targets')
  p.label(title, x + 17, y + 11, hot ? white : grey)
  return checked
}

// The Achiv material family supplies the title strip, check states, badges
// and buttons. A live task list is returned by the server, not by layout.bin.
function objectives() {
  return [
    ['sword', tr('Охота на монстров', 'Hunting monsters'), 100, 100, 'gold'],
    ['shield', tr('Сражения на арене', 'Arena battles'), 3, 5, 'crystal'],
    ['scroll', tr('Выполнение заданий', 'Completing quests'), 2, 3, 'spell'],
    ['helmet', tr('Улучшение экипировки', 'Gear enchantment'), 5, 5, 'enchant'],
    ['staff', tr('Победа над рейд-боссом', 'Defeating a raid boss'), 0, 1, 'ruby'],
    ['s1040', tr('Помощь группе', 'Supporting the party'), 4, 10, 'potion'],
    ['gloves', tr('Создание предметов', 'Crafting items'), 3, 3, 'adena'],
  ] as const
}
export function achievements(p: Painter) {
  p.layer('achievements', 50, -22, 800, 595, () => {
    const sectionNames = [tr('Ежедневные', 'Daily'), tr('Еженедельные', 'Weekly'), tr('Достижения', 'Achievements')]
    const page = p.chosen('period', 3)
    boardShell(p, tr('Достижения', 'Achievements'), sectionNames, page, i => 'period' + i)
    const hide = check(p, 31, 90, 'hide', tr('Скрыть выполненные', 'Hide completed'))
    const ready = check(p, 211, 90, 'ready', tr('Только с наградой', 'With reward only'))
    const tasks = objectives().map(([picture, title, current, total, prize], i) => {
      const multiplier = [1, 5, 20][page]!
      const progress = page && i === 0 ? current : current * multiplier
      return { picture, title, progress, goal: total * multiplier, prize, id: i }
    })
    const completed = tasks.filter(t => t.progress >= t.goal).length
    p.label(tr('Выполнено: ', 'Completed: ') + completed + ' / ' + tasks.length, 765, 101, gold, 'right', 11, true)
    const columns = [tr('Задание', 'Mission'), tr('Прогресс', 'Progress'), tr('Награда', 'Reward'), tr('Состояние', 'Status')]
    const widths = [334, 121, 106, 183]
    let left = 28
    const order = p.chosen('sort', 4, -1)
    for (const [i, name] of columns.entries()) {
      const width = widths[i]!, s = state(p, left, 120, width, 16, 'sort' + i)
      p.box('Achiv.GoldListCTRL_DF_Title' + regular[s], left, 120, width, 16, 'community')
      p.label(name, left + Math.floor(width / 2), 132, order === i ? gold : white, 'center')
      left += width
    }
    const rows = tasks.filter(t => (!hide || t.progress < t.goal) && (!ready || t.progress === t.goal))
    if (order !== -1) {
      rows.sort((a, b) => order === 0 ? a.title.localeCompare(b.title) :
        order === 2 ? a.prize.localeCompare(b.prize) : a.progress / a.goal - b.progress / b.goal)
      if (p.count('sort' + order) % 2 === 0) rows.reverse()
    }
    p.box('frame.cb_frame', 28, 138, 744, 349, 'community')
    const selected = p.chosen('row' + page + '-', 7, -1)
    for (const [i, task] of rows.entries()) {
      const y = 141 + i * 49
      const id = 'row' + page + '-' + task.id
      const hot = p.hit('action', 30, y, 740, 48, id)
      const done = task.progress >= task.goal
      if (hot || selected === task.id) p.box('ListCtrl.ListCtrl_DF_Highlight', 30, y, 740, 48)
      else if (i % 2) p.box('GroupBox.GroupBox_df_LineBack', 30, y, 740, 48)
      p.slot(40, y + 6, task.picture)
      p.label(task.title, 89, y + 28, hot ? gold : white)
      p.label(task.progress + ' / ' + task.goal, 422, y + 28, done ? cyan : grey, 'center')
      p.slot(518, y + 6, task.prize)
      const reset = !done && task.progress > 0
      const key = done ? 'Done' : reset ? 'Reset' : 'Go'
      const text = done ? tr('Выполнено', 'Completed') : reset ? tr('В процессе', 'In progress') : tr('К заданию', 'View mission')
      action(p, 'Achiv.' + key + '_DF', text, 610, y + 9, 138, id, selected === task.id, 21)
    }
    if (!rows.length) p.label(tr('Нет подходящих заданий', 'No matching missions'), 400, 305, grey, 'center')
    p.box('frame.GroupDeco_DF', 122, 504, 556, 49, 'community')
    const detail = rows.find(row => row.id === selected)
    const complete = completed === tasks.length ? tr('Все задания выполнены', 'All missions completed') :
      tr('Осталось выполнить: ', 'Remaining missions: ') + (tasks.length - completed)
    p.label(detail ? detail.title + '   ·   ' + detail.progress + ' / ' + detail.goal : complete,
      400, 533, gold, 'center', 12, true)
  })
}
