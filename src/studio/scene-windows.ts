import { tr } from './i18n.ts'
import { artwork, gold, grey, icon, sprite, type ScenePainter, white } from './scene-draw.ts'
import { gaugeText } from './scene-game.ts'
import wardrobe from '../../assets/theme/wardrobe/samples.json' with { type: 'json' }
import {
  actions, bag, chat, type frames, gear, gridPanels, jewels, origin, outer, slotStep,
  scrollThumb, skillColumns, skillGroups, skillHeight, skillStart, skillView, systemChat,
} from './window-geometry.ts'

type Sheet = Parameters<typeof sprite>[0]
type Painter = ScenePainter
const { x: L, y: T } = origin

function windowAt(p: Painter, id: keyof typeof frames, x: number, y: number, title: string, draw: () => void) {
  const { width, height } = outer(id)
  p.layer(id, x, y, width, height, () => {
    p.pane(width, height, title, true, true, id === 'actions' || id === 'menu' ? 'darker' : 'normal')
    draw()
  })
}

function stamp(p: Painter, sheet: Sheet, x: number, y: number, i = 0, width?: number, height?: number) {
  const src = sprite(sheet), w = width ?? src.width
  p.ctx.drawImage(src, w * i, 0, w, src.height, x, y, w, height ?? src.height)
}
export function state(p: Painter, x: number, y: number, w: number, h: number, action?: string) {
  return p.hit('action', x, y, w, h, action) ? p.options.pressed ? 2 : 1 : 0
}
function animation(p: Painter, name: string, count: number) {
  const index = (p.options.frame ?? 0) % count + 1
  return name + '_anim' + String(index).padStart(2, '0')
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
function item(p: Painter, sheet: 'actions' | 'bag' | 'gear' | 'skills' | 'passives',
    index: number, x: number, y: number, framed = false) {
  const image = sheet === 'actions' ? sprite(sheet) : artwork('wardrobe:' + sheet, wardrobe[sheet])
  p.ctx.drawImage(image, 32 * index, 0, 32, 32, x + 1, y + 1, 32, 32)
  const hover = p.over(x, y, 34, 34)
  if (hover || framed) {
    const suffix = hover ? p.options.pressed ? '_Down' : '_Over' : ''
    p.cut('ItemWindow.ItemWindow_DF_Frame' + suffix, x, y, 34, 34)
  }
  return hover
}

function gearPanel(p: Painter) {
  // EquipBg and EquipSlotBg @511672, @511182 share a 204×365 crop.
  p.cut('InventoryWnd.Inventory_DF_EquipBg', L, T + 28, 204, 365)
  // The model is content, never a texture to be written. Its transparent
  // silhouette sits between the pedestal and EquipSlotBg. The user can also
  // inspect the entire design underneath without affecting the active set.
  const hidden = p.count('model') % 2 !== 0
  const drawer = p.count('jewels') % 2 !== 0 && p.over(L + 91, T + 30, 130, 145)
  if (!drawer && p.hit('action', L + 68, T + 76, 56, 238, 'model')) {
    const title = hidden ? tr('Показать персонажа', 'Show character') : tr('Скрыть персонажа', 'Hide character')
    p.tooltip((left, top) => p.label(title, left + 8, top + 17, gold), Math.ceil(p.ctx.measureText(title).width) + 18, 26)
  }
  if (!hidden) p.ctx.drawImage(artwork('wardrobe:player', wardrobe.player), L + 34, T + 68)
  p.cut('InventoryWnd.Inventory_DF_EquipSlot', L, T + 28, 204, 365, 'vitality')
  for (const [i, [x, y]] of gear.entries()) item(p, 'gear', i, L + x, T + y)
  for (let i = 0; i < 3; i++) stamp(p, 'henna', L + 47, T + 76 + i * 20, i, 16)
  for (let i = 0; i < 6; i++) {
    p.cut('InventoryWnd.Inventory_DF_TalismanSlot_Disable', L + 58 + i % 3 * 17, T + 351 + (i < 3 ? 0 : 18), 16, 16)
  }
  p.cut('InventoryWnd.Inventory_DF_TalismanAllow', L + 103, T + 363, 16, 16, 'vitality')
  for (const [i, side] of ['Right', 'Left'].entries()) {
    const x = L + (i ? 103 : 58), y = T + 327
    const suffix = ['', '_Over', '_Down'][state(p, x, y, 44, 23)]
    p.cut('InventoryWnd.Inventory_DF_Btn_Rotate' + side + suffix, x, y, 44, 23)
  }
  const pressed = state(p, L + 76, T + 32, 15, 15, 'jewels') === 2
  p.cut('Button.Button_DF_Right' + (pressed ? '_Down' : ''), L + 76, T + 32, 15, 15)
}

// EquipItem_Jewel_Window @512189 is a child, not permanent content drawn
// on top of the equipment slots. Its parent moves the drawer with it.
function jewelDrawer(p: Painter) {
  const x = L + 91, y = T + 30
  p.hit('action', x, y, 130, 145)
  p.box('Windows.Windows_DF_Drawer_Bg', x, y, 130, 145)
  p.label(tr('Самоцветы', 'Jewels'), x + 12, y + 21)
  p.cut('InventoryWnd.Inventory_enchant_bg', x + 11, y + 26, 108, 108, 'vitality')
  p.cut('InventoryWnd.Inventory_DF_JewelSlot', x + 22, y + 37, 86, 86, 'vitality')
  // EquipItem_Brooch @514903 uses the same dedicated frame in both
  // states, unlike the six surrounding EquipItem_Jewel children.
  stamp(p, 'gear', x + 49, y + 64, 16, 32)
  p.cut('InventoryWnd.Inventory_brooch_panel', x + 48, y + 63, 34, 34, 'vitality')
  for (const [i, [dx, dy]] of jewels.entries()) {
    if (i < 3) p.ctx.drawImage(icon((['emerald', 'ruby', 'crystal'] as const)[i]!), x + dx, y + dy, 16, 16)
    else p.cut('InventoryWnd.Inventory_DF_TalismanSlot_Disable', x + dx, y + dy, 16, 16)
  }
  const close = state(p, x + 106, y + 8, 15, 15, 'jewels')
  p.cut('Frames.frames_df_btn_close' + ['', '_Over', '_Down'][close], x + 106, y + 8, 15, 15)
}

function inventoryFooter(p: Painter) {
  // ScrydeButton1..3 @533500..534091. Only the gold button is bound to
  // an animation at rest. The stock capture has no class-only crystallizer.
  const y = T + 352
  for (const [i, name] of ['RollTheDice', 'RollTheGold', 'RepostGift'].entries()) {
    const x = L + 205 + i * 39, s = state(p, x, y, 39, 40)
    const asset = name === 'RollTheGold' && !s ? animation(p, name, 15) : name + ['', '_over', '_down'][s]
    p.cut('InventoryWnd.' + asset, x, y, 39, 40, 'vitality')
  }
  // TrashButton @534696: a press uses the idle art. The separate _drag
  // resource is only displayed when an item is dragged over the bin.
  const trash = state(p, L + 515, y, 39, 40)
  p.cut('InventoryWnd.inventory_trash' + (trash === 1 ? '_over' : ''), L + 515, y, 39, 40, 'chat')
  stamp(p, 'currency', L + 381, T + 359, 0, 18)
  stamp(p, 'currency', L + 382, T + 376, 1, 18)
  p.box('GroupBox.GroupBox_DF_Text', L + 402, T + 356, 110, 18)
  p.label('99,994,519,721', L + 508, T + 368, white, 'right')
  // Weight is its own three-part bar, not an HP/MP or EXP gauge. Keep both
  // end caps at native width even for a partly filled meter.
  const weight = 34.63, full = 110
  for (const track of [true, false]) {
    const path = 'Gauges.Gauge_DF_Large_Weight_' + (track ? 'bg_' : '')
    const w = track ? full : Math.round(full * weight / 100)
    p.cut(path + 'Left1', L + 402, T + 376, 4, 13)
    const center = p.get(path + 'Center1')!
    p.ctx.drawImage(center, 0, 0, 4, 13, L + 406, T + 376, w - 8, 13)
    p.cut(path + 'Right1', L + 402 + w - 4, T + 376, 4, 13)
  }
  const label = weight.toFixed(2).replace('.', tr(',', '.')) + '%'
  gaugeText(p, label, L + 402 + Math.floor((full - label.length * 8) / 2), T + 376)
}

export function inventory(p: Painter, x: number, y: number) {
  windowAt(p, 'inventory', x, y, tr('Инвентарь', 'Inventory'), () => {
    gearPanel(p)
    p.box('tab.Tab_DF_bg', L + 204, T + 31, 350, 321)
    tabLine(p, L + 372, T + 31, 177)
    const quests = p.tabs([tr('Обычные', 'General'), tr('Квесты', 'Quest')], L + 212, T + 31, bag.tabWidth)
    p.box('EditBox.EditBox_DF_bg', L + 378, T + 35, 100, 16)
    const clear = state(p, L + 481, T + 36, 14, 14)
    p.cut('InventoryWnd.ClearBtn' + ['', '_over', '_down'][clear], L + 481, T + 36, 14, 14, 'vitality')
    p.label('(38/' + bag.capacity + ')', L + 549, T + 47, gold, 'right')
    const left = L + bag.x, top = T + bag.y
    const visible = bag.rows * slotStep
    const height = quests ? visible : Math.ceil(bag.capacity / bag.columns) * slotStep
    const max = height - visible
    const offset = p.scrollArea('bag', left, top, bag.columns * slotStep, visible, max, slotStep)
    p.ctx.save()
    p.ctx.beginPath()
    p.ctx.rect(left, top, bag.columns * slotStep, visible)
    p.ctx.clip()
    grid(p, left, top - offset % slotStep, bag.columns, bag.rows + Number(offset % slotStep !== 0))
    if (!quests) {
      const reverse = p.count('align') % 2, count = wardrobe.bag.width / 32
      for (let i = 0; i < count; i++) {
        const col = i % bag.columns, row = Math.floor(i / bag.columns)
        const dy = row * slotStep - offset
        if (dy > -slotStep && dy < visible) item(p, 'bag', reverse ? count - 1 - i : i, left + 1 + col * slotStep, top + dy)
      }
    }
    p.ctx.restore()
    const align = state(p, L + 535, top, 15, 15, 'align')
    p.cut('InventoryWnd.Inventory_DF_Btn_Align' + ['', '_over', '_down'][align], L + 535, top, 15, 15, 'vitality')
    const thumb = scrollThumb(271, visible, height)
    scroll(p, L + 535, top + 17, 271, thumb, max ? offset / max : 0)
    p.scrollBar('bag', L + 535, top + 17, 271, thumb)
    inventoryFooter(p)
    if (p.count('jewels') % 2) jewelDrawer(p)
  })
}

function actionWindow(p: Painter, x: number, y: number) {
  windowAt(p, 'actions', x, y, tr('Действия', 'Actions'), () => {
    const labels = [tr('Основные', 'Basic'), tr('Группа', 'Party'), tr('Метки', 'Tokens'), tr('Общение', 'Social')]
    for (const [i, group] of actions.entries()) {
      const top = T + group.top
      p.label(labels[i]!, L + 14, top - 7)
      grid(p, L + 6, top, 8, group.rows)
      for (let j = 0; j < group.count; j++) {
        item(p, 'actions', group.start + j, L + 7 + j % 8 * slotStep, top + Math.floor(j / 8) * slotStep, true)
      }
    }
  })
}

function skills(p: Painter, x: number, y: number) {
  windowAt(p, 'skills', x, y, tr('Умения', 'Skills'), () => {
    // TexTabBg @709844, TexTabBgLine @710078, TabCtrl @710317.
    p.box('tab.Tab_DF_bg', L, T + 31, 258, 445)
    tabLine(p, L + 164, T + 31, 90)
    const tab = p.tabs([tr('Активные', 'Active'), tr('Пассивные', 'Passive')], L + 8, T + 31, 156)
    // Skill heights and collapsed state are dynamic. Keep the 243×408
    // ASkillScroll viewport fixed; clip the last visible row at the bottom.
    const groups = tab ? [{ start: 0, count: wardrobe.passives.width / 32 }] : skillGroups
    // sysstring IDs 1703, 1694–1699 in the two client language tables.
    const names = tab ? [tr('Способности', 'Ability Skills')] :
      [tr('Физические умения', 'Physical Skills'), tr('Магические умения', 'Magic Skills'),
        tr('Усиливающие умения', 'Reinforcement Skills'), tr('Ослабляющие умения', 'Weaken Skills'),
        tr('Переключающиеся умения', 'Toggle Skill'), tr('Умения клана/героя', 'Clan/Noblesse/Hero Skills')]
    const sections = groups.map((group, i) => {
      const action = 'fold' + tab + '-' + i, folded = p.count(action) % 2 !== 0
      return { group, action, folded, height: skillHeight(folded ? 0 : group.count) }
    })
    const content = sections.reduce((sum, s) => sum + s.height, 0)
    const max = Math.max(0, content - skillView.height)
    const key = tab ? 'passive' : 'active'
    const start = T + skillView.y, end = start + skillView.height
    const offset = p.scrollArea(key, L + skillView.x, start, skillView.width, skillView.height, max, slotStep)
    p.ctx.save()
    p.ctx.beginPath()
    p.ctx.rect(L + skillView.x, start, skillView.width, skillView.height)
    p.ctx.clip()
    let cursor = T + skillStart - offset
    for (const [i, { group, action, folded, height }] of sections.entries()) {
      const top = cursor
      cursor += height
      if (cursor <= start || top >= end) continue
      // The canvas clip does not affect hit testing. Keep a partially
      // visible header from swallowing clicks on tabs or Enchant Skill.
      const hitTop = Math.max(top, start), hitHeight = Math.min(end, top + 16) - hitTop
      const hover = hitHeight > 0 && p.hit('action', L + 12, hitTop, 16, hitHeight, action)
      const glyph = 'QuestWnd' + (folded ? 'Plus' : 'Minus') + 'Btn'
      p.cut('QuestWnd.' + (hover ? glyph.toLowerCase() + '_over' : glyph), L + 12, top, 16, 16, 'chat')
      p.label(names[i]!, L + 32, top + 10)
      if (folded) continue
      const rows = Math.ceil(group.count / skillColumns)
      p.box('GroupBox.GroupBox_DF_2nd', L + 12, top + 18, 221, rows * slotStep + 7)
      grid(p, L + 15, top + 22, skillColumns, rows)
      for (let j = 0; j < group.count; j++) {
        item(p, tab ? 'passives' : 'skills', group.start + j, L + 16 + j % skillColumns * slotStep,
          top + 22 + Math.floor(j / skillColumns) * slotStep, true)
      }
    }
    p.ctx.restore()
    const thumb = scrollThumb(skillView.height, skillView.height, content)
    scroll(p, L + 235, start, skillView.height, thumb, max ? offset / max : 0)
    p.scrollBar(key, L + 235, start, skillView.height, thumb)
    p.button(tr('Улучшить', 'Enchant Skill'), L + 55, T + 479, 150, undefined, undefined, true)
  })
}

function menu(p: Painter, x: number, y: number) {
  windowAt(p, 'menu', x, y, tr('Меню', 'Menu'), () => {
    const buttons = [
      ['bars', 'Post', tr('Почтовый ящик', 'Mailbox')],
      ['bars', 'Macro', tr('Макросы (Alt+R)', 'Macros (Alt+R)')],
      ['vitality', 'Board', tr('Магазин (Alt+B)', 'Store (Alt+B)')],
      ['vitality', 'Website', tr('Перейти на сайт', 'Website')],
      ['vitality', 'Gold', tr('Получить Золото', 'Get Gold')],
      ['bars', 'Help', tr('Задать вопрос', 'Support')],
      ['bars', 'Option', tr('Настройки', 'Options')],
      ['bars', 'ReStart', tr('Перезапуск', 'Restart')],
      ['bars', 'Exit', tr('Выход', 'Exit')],
    ] as const
    // SystemMenuWnd @1714296: the stripe starts 3px before each even icon.
    for (const [i, [file, name, label]] of buttons.entries()) {
      const y = T + 35 + 38 * i
      if (i % 2) p.box('GroupBox.GroupBox_df_LineBack', L + 1, y - 3, 162, 38)
      const s = state(p, L + 7, y, 36, 36)
      const suffix = file === 'bars' ? ['', '_Over', '_Down'][s] : ['', '_over', '_down'][s]
      const asset = name === 'Gold' && !s ? animation(p, 'CoinPurchase', 10) : 'SystemMenuWnd_df_' + name + suffix
      p.cut('SystemMenuWnd.' + asset, L + 7, y, 36, 36, file)
      p.label(label, L + 47, y + 20)
    }
  })
}

export function windows(p: Painter) {
  actionWindow(p, 32, 5)
  skills(p, 370, 12)
  menu(p, 668, 79)
}

// ChatWnd and SystemMsgWnd share only the head and the repeatable 15px
// strip. SystemMsgBottomTex comes from patch, not CH3's namesake.
function logPanel(p: Painter, height: number) {
  const path = 'ChatWnd.chatting_'
  const { width, inset } = chat
  p.cut(path + 'back2', 0, 0, width, inset, 'chat')
  const body = p.get(path + 'back3', 'chat')!
  p.ctx.drawImage(body, 0, 0, width, 15, 0, inset, width, height - 2 * inset)
  const over = p.hit('resize', -1, -4, 25, 12, 'size')
  p.cut(path + 'sizecontrol' + (over ? '_over' : ''), -1, -4, 32, 16, 'chat')
}

// The upper grip protrudes from both chat panels. Keep the four-pixel
// ledge interactive even though it is outside the scrolling log.
const grip = [{ x: -1, y: -4, w: 25, h: 4 }]
function systemMessages(p: Painter, x: number, y: number) {
  const { width, gap } = systemChat
  const height = systemChat.height - (p.options.offsets.get('system-chat:size')?.y ?? 0)
  p.layer('system-chat', x, y - gap - height, width, height, () => {
    const locked = p.count('lock') % 2 === 0
    if (!locked) p.hit('move', 0, 0, width, height)
    logPanel(p, height)
    p.cut('ChatWnd.chatting_system', 0, height - chat.inset, width, chat.inset, 'vitality')
    // At the minimum size the two 8px caps overlap by one scanline.
    scroll(p, 5, 9, height - 32, 15, true)
    const s = state(p, 5, height - 19, 15, 15, 'lock')
    const key = locked ? 'Lock' : s ? 'Unlock' : 'UnLock'
    p.cut('ShortcutWnd.' + key + ['', '_over', '_down'][s], 5, height - 19, 15, 15, 'vitality')
    if (p.options.emptySystemLog) return
    const lines = [
      ...[27, 24, 8].flatMap(arena => [
        [grey, tr('Grand Olympiad Manager: На Арене ', 'Grand Olympiad Manager: Arena ') + arena +
          tr(' скоро начнутся', ' will soon host')] as const,
        [grey, tr(' одиночные поединки между игроками любых классов.', ' singles matches for all classes.')] as const,
      ]),
      [gold, tr('Теперь агрессивные монстры могут напасть на Вас.', 'Aggressive monsters can now attack you.')],
    ] as const
    p.ctx.letterSpacing = '0.3px'
    for (const [i, [color, text]] of lines.entries()) {
      const base = height - 16 - (lines.length - 1 - i) * 15
      if (base >= 14) p.label(text, 24, base, color)
    }
  }, grip)
}

export function messages(p: Painter, x: number, y: number) {
  const offset = p.options.offsets.get('chat:size')?.y ?? 0
  const height = chat.height - offset
  y += offset
  systemMessages(p, x, y)
  // ChatWnd @224171: the tabs sit below the log.
  const path = 'ChatWnd.chatting_'
  const { width, inset, foot } = chat
  p.layer('chat', x, y, width, height, () => {
    p.hit('move', 0, 0, width, height)
    logPanel(p, height - foot)
    p.cut(path + 'back4', 0, height - foot - inset, width, inset, 'chat')
    p.cut(path + 'back1', 0, height - foot, width, foot, 'chat')
    for (const [i, offset] of [49, 25, 6].entries()) {
      const y = height - offset - 15
      const s = state(p, 5, y, 15, 15)
      if (i === 2) p.cut('Msn.chatting_msn4' + ['', '_over', '_down'][s], 5, y, 15, 15, 'chat')
      else p.cut(path + (i ? 'fontsize' : 'option') + ['1', '1_over', '2'][s], 5, y, 15, 15, 'vitality')
    }
    p.cut(path + 'imeen', 24, height - 21, 15, 15, 'vitality')
    const labels = [tr('Все', 'All'), tr('+Торг', '+Trade'), tr('#Пати', '#Party'), tr('@Клан', '@Clan'), tr('*Поиск', '*Search')]
    const tab = p.chosen('channel', labels.length)
    for (const [i, label] of labels.entries()) {
      const x = 22 + 64 * i
      const hover = p.hit('action', x, height - foot, 64, 23, 'channel' + i)
      p.cut(path + (i === tab ? 'tab1' : hover ? 'tab2_over' : 'tab2'), x, height - foot, 64, 23, 'chat')
      p.label(label, x + 32, height - foot + 15, white, 'center')
    }
    scroll(p, 5, 9, height - 77, 16, true)
    const lines = [
      [0, white, 'MoonCat: ' + tr('Идём в Гиран?', 'Heading to Giran?')],
      [1, '#f2b1ff', 'Astra: ' + tr('Куплю кристаллы S', 'Buying S crystals')],
      [2, '#91dcff', 'Noctis: ' + tr('Уже в городе.', 'In town already.')],
      [3, '#93ec81', 'Selene: ' + tr('Жду у ворот.', 'Waiting by the gates.')],
      [4, '#38deda', 'MoonCat: ' + tr('Собираю группу!', 'Forming a party!')],
      [2, '#38deda', 'Selene: ' + tr('Нужен целитель', 'Looking for a healer')],
      [1, '#f2b1ff', 'Astra: ' + tr('Продам рецепт', 'Selling a recipe')],
      [3, '#93ec81', 'Noctis: ' + tr('Встречаемся у ворот', 'Meet at the gate')],
    ] as const
    p.ctx.letterSpacing = '0.3px'
    let row = height - foot - 14
    for (const [channel, color, line] of lines) if (tab === 0 || tab === channel) {
      if (row < 14) break
      p.label(line, 24, row, color)
      row -= 15
    }
  }, grip)
}

function quest(p: Painter, x: number, y: number) {
  windowAt(p, 'quest', x, y, tr('Квесты', 'Quests'), () => {
    // QuestTreeTab @1223380: five 51px tabs. MainTreeBg @1227254.
    const labels = [tr('Однокр.', 'One-off'), tr('Повтор.', 'Repeat'), tr('Эпич.', 'Epic'), tr('Измен.', 'Class'), tr('Особый', 'Special')]
    p.box('tab.Tab_DF_bg', L + 1, T + 31, 270, 347)
    tabLine(p, L + 264, T + 31, 2)
    p.tabs(labels, L + 9, T + 31, 255)
    p.label(tr('Принятый квест', 'Active quest'), L + 11, T + 69)
    p.label('(0/40)', L + 262, T + 69, gold, 'right')
    p.box('GroupBox.GroupBox_DF', L + 7, T + 76, 257, 295)
    scroll(p, L + 248, T + 79, 290)
    p.box('GroupBox.GroupBox_DF', L + 4, T + 382, 261, 27)
    for (const [i, offset] of [12, 163].entries()) {
      const key = 'check' + i
      const x = L + offset, y = T + 389
      p.hit('action', x, y, i ? 109 : 130, 17, key)
      const checked = (p.count(key) + i) % 2
      p.cut('Control.CheckBox' + (checked ? '_checked' : ''), x, y, 16, 16, 'targets')
      const label = i ? tr('Локация', 'Location') : tr('Без автооповещения', 'No auto alerts')
      p.label(label, x + 17, y + 9)
    }
    p.button(tr('Подробно', 'Details'), L + 86, T + 412, 100, undefined, undefined, true)
  })
}

function clan(p: Painter, x: number, y: number) {
  windowAt(p, 'clan', x, y, tr('Клан', 'Clan'), () => {
    p.box('GroupBox.GroupBox_DF', L + 6, T + 34, 317, 58)
    p.box('Divider.Divider_DF', L + 164, T + 38, 2, 50)
    const info = [tr('Клан', 'Clan'), tr('Лидер', 'Leader'), tr('База', 'Base'), tr('Статус', 'Status'), tr('Уровень', 'Level'), 'Gear Score']
    for (const [i, label] of info.entries()) {
      const y = T + 48 + i % 3 * 17
      p.label(label, L + (i < 3 ? 14 : 173), y, grey)
      p.label(':', L + (i < 3 ? 57 : 237), y, grey)
      p.label(i === 0 ? tr('Нет', 'None') : i === 4 ? '0' : '', L + (i < 3 ? 68 : 248), y, gold)
    }
    p.box('GroupBox.GroupBox_DF', L + 6, T + 97, 317, 192)
    p.label('(0/0)', L + 315, T + 115, gold, 'right')
    // ClanMemberList @312709: 5 columns, 8 alternating rows, 19px header.
    const widths = [132, 33, 34, 55, 59]
    const columns = [tr('Имя', 'Name'), '', tr('Ур.', 'Lv.'), 'GS', tr('Статус', 'Status')]
    let left = L + 8
    for (const [i, width] of widths.entries()) {
      const s = state(p, left, T + 125, width, 19)
      p.box('ListCtrl.ListCTRL_DF_Title' + ['', '_Over', '_Down'][s], left, T + 125, width, 19)
      p.label(columns[i]!, left + Math.floor(width / 2), T + 137, white, 'center')
      left += width
    }
    p.box('ListCtrl.ListCTRL_DF_Decoration', L + 7, T + 125, 315, 19)
    stamp(p, 'role', L + 148, T + 127)
    for (let i = 1; i < 8; i += 2) p.box('GroupBox.GroupBox_df_LineBack', L + 8, T + 143 + 18 * i, 313, 18)
    const labels = [
      tr('Звание', 'Rank'), tr('Привилегии', 'Privileges'), tr('Доска', 'Board'),
      tr('Клан', 'Clan'), tr('Штрафы', 'Penalties'), tr('Выйти', 'Leave'),
      tr('Войны', 'Wars'), tr('Вражда', 'Enemies'), tr('Статистика', 'Stats'),
      tr('Пригласить', 'Invite'), tr('Права', 'Rights'), tr('Эмблемы', 'Crests'),
    ]
    for (const [i, title] of labels.entries()) {
      p.button(title, L + 37 + i % 3 * 86, T + 291 + Math.floor(i / 3) * 27, 84,
        undefined, i === 2 || i === 11 ? 'disable' : undefined, true)
    }
    const bx = L + 12, by = T + 103
    const down = state(p, bx, by, 215, 17, 'drop')
    p.box('EditBox.EditBox_DF_bg', bx, by, 215, 17)
    p.put('Combobox.Combobox_DF_Btn' + ['', '_Over', '_Down'][down], bx + 199, by)
    if (p.count('drop') % 2) {
      p.hit('action', bx, by + 17, 215, 21, 'drop')
      p.box('Combobox.ComboBox_DF_Dropmenu_Bg', bx, by + 17, 215, 21)
      p.label(tr('Нет', 'None'), bx + 6, by + 31, grey)
    }
  })
}

export function controls(p: Painter) {
  quest(p, 116, 45)
  clan(p, 439, 65)
}
