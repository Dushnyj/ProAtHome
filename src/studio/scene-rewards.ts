import { artwork, gold, grey, icon, white, type Icon, type ScenePainter as Painter } from './scene-draw.ts'
import samples from '../../assets/theme/hud-samples.json' with { type: 'json' }
import { desktop } from './scene-layout.ts'
import { state } from './scene-controls.ts'
import { tr } from './i18n.ts'
import { rail } from './scene-game.ts'
import { origin } from './window-geometry.ts'

export const rewardLayout = {
  AttendCheckWnd: [75890, 634, 368],
  AttendCheckSlot: [72743, 76, 116],
  ScrydeTimerWnd: [1388645, 165, 69],
  MenuWnd: [761027, 170, 92],
  NoticeWnd: [874810, 170, 38],
} as const

const { x: L, y: T } = origin
const gifts: Icon[] = ['scroll', 'potion', 'shot', 'crystal', 'gold', 'enchant', 'spell', 'adena',
  'ring', 'necklace', 'emerald', 'ruby', 'staff', 'helmet']
const sheet = 'AttendCheckWnd.'
function attendance(p: Painter) {
  // 622 × 202 ScrollAreaWnd starts at (6,118). Seven 76 × 116 day
  // templates are separated by a four-pixel gap, not a rescaled atlas.
  const page = ((p.count('next') - p.count('prev')) % 4 + 4) % 4
  const received = p.count('receive') > 0
  p.pane(650, 385, tr('Награды за вход', 'Daily rewards'), 'patch-small')
  p.box('GroupBox.GroupBox_DF_4th', L + 3, T + 40, 628, 287, 'vitality')
  p.cut(sheet + 'TopBg', L + 61, T + 41, 512, 80, 'vitality')
  p.cut(sheet + 'BottomBg', L + 31, T + 123, 572, 200, 'vitality')
  p.box(sheet + 'Attend_BgPattern', L + 6, T + 122, 622, 202, 'vitality')
  const help = state(p, L + 593, T + 8, 15, 15)
  p.cut('Frames.Frame_HelpBtn' + ['', '_over', '_down'][help], L + 593, T + 8, 15, 15, 'vitality')
  const center = L + 317
  p.label(tr('Заходите в игру каждый день и получайте награды.', 'Log in every day to collect rewards.'),
    center, T + 78, white, 'center', 12, true)
  p.label(tr('Дней в игре: ', 'Days in game: ') + (received ? 4 : 3), center, T + 96, gold, 'center')
  for (let i = 0; i < 7; i++) {
    const day = page * 7 + i + 1
    const x = L + 39 + i * 80, y = T + 134
    const item = gifts[(day - 1) % gifts.length]!
    const collected = day < 4 || (day === 4 && received)
    const active = day === 4 && !received
    const hover = p.hit('action', x, y, 76, 116)
    const face = collected ? 'Stamp' : active || hover ? 'Highlight' : 'Normal'
    p.cut(sheet + 'SlotBg_' + face, x, y, 76, 116, 'vitality')
    p.label(tr('День ', 'Day ') + day, x + 38, y + 22, active ? gold : white, 'center', 11, true)
    p.ctx.drawImage(icon(item), x + 22, y + 42)
    if (collected) p.cut(sheet + 'RedCheckEffect', x + 11, y + 33, 54, 47, 'vitality')
    const label = collected ? tr('Получено', 'Claimed') : active ? tr('Сегодня', 'Today') : '×' + (i + 1)
    p.label(label, x + 38, y + 102, active ? gold : grey, 'center')
    if (i < 6) p.cut(sheet + 'Attend_DayObject_Arrow', L + 114 + i * 80, T + 188, 5, 12, 'vitality')
    if (hover) p.tooltip((left, top) => {
      p.ctx.drawImage(icon(item), left + 9, top + 8)
      p.label(tr('День ', 'Day ') + day, left + 51, top + 20, gold)
      p.label(label, left + 51, top + 36)
    }, 136, 48)
  }
  for (const [i, side] of ['Left', 'Right'].entries()) {
    const x = L + (i ? 605 : 10)
    const inactive = page === (i ? 3 : 0)
    const hover = !inactive && p.hit('action', x, T + 122, 19, 194, i ? 'next' : 'prev')
    p.cut(sheet + side + 'Button' + (inactive ? '_disable' : hover ? '_over' : ''), x, T + 122, 19, 194, 'vitality')
  }
  p.box('ScrollBar.ScrollBg', L + 33, T + 259, 568, 15, 'vitality')
  p.box('ScrollBar.Scroll_DF_Hor_SliderBar', L + 31 + Math.round(page * 425 / 3), T + 260, 143, 13, 'vitality')
  p.label((page + 1) + ' / 4', center, T + 304, white, 'center')
  p.button(received ? tr('Получено', 'Claimed') : tr('Получить', 'Claim'), center - 74, T + 332,
    148, 'receive', received || page !== 0 ? 'disable' : undefined)
  if (help) p.tooltip((x, y) => p.label(tr('Награда доступна раз в день.', 'One reward is available per day.'), x + 9, y + 18), 202, 28)
}

function timer(p: Painter) {
  const locked = p.count('lock') % 2 === 0
  if (!locked) p.hit('move', 0, 0, 165, 69)
  p.cut('ItemWindow.SlotBox_Default', 17, 16, 34, 34, 'vitality')
  p.ctx.drawImage(artwork('reward:silver', samples.items.silver), 18, 17)
  p.cut('ItemWindow.ItemWindow_DF_Frame', 17, 16, 34, 34)
  p.label('1', 18, 49, white, 'left', 9)
  // Frame 01 starts dark. Use the middle of the native cycle when paused.
  const index = String((p.options.frame ?? 5) % 22 + 1).padStart(2, '0')
  p.cut('ScrydeTimerWnd.RewardIconFrame_anim' + index, 6, 0, 56, 66, 'vitality')
  // ScrydeTimerWnd @1390046..1390962. No window plate behind the clock.
  p.label(tr('Серебряная М..', 'Silver Coin'), 61, 24, white, 'left', 12)
  p.label('04', 91, 50, white, 'right', 24)
  p.label(':', 98, 50, white, 'center', 24)
  p.label('20', 106, 50, white, 'left', 24)
  const s = state(p, 141, 39, 15, 15, 'lock')
  p.cut('ShortcutWnd.' + (locked ? 'Lock' : s ? 'Unlock' : 'UnLock') + ['', '_over', '_down'][s], 141, 39, 15, 15, 'vitality')
}

function notifications(p: Painter, compact = false) {
  p.hit('move', 0, 0, 170, compact ? 38 : 80)
  const names = ['WorldExchange', 'Achieve', 'Lock', 'Ability']
  const captions = [tr('Биржа', 'Exchange'), tr('Достижения', 'Achievements'), tr('Блокировка', 'Lock'), tr('Способности', 'Abilities')]
  const bright = (p.options.frame ?? 0) % 11 >= 8
  for (const [i, name] of names.entries()) {
    // At rest the live client packs visible notices from the right.
    if (compact && i >= 3) break
    const x = compact ? 124 - i * 40 : 4 + i * 41
    const s = state(p, x, 0, 40, 38)
    const suffix = s === 2 ? 'down' : s === 1 ? 'over' : bright ? 'anim02' : 'anim01'
    p.cut('NoticeWnd.' + name + 'Btn_' + suffix, x, 0, 40, 38, 'vitality')
    if (s) p.tooltip((u, v) => p.label(captions[i]!, u + 8, v + 18, gold), 119, 28)
  }
  if (compact) return
  // Console notifications use their own 32px plate and light state.
  const buttons = ['MailBtn', 'QuestBtn', 'TutorialBtn', 'PremiumItemBtn', 'BirthDayPresentBtn']
  const titles = [tr('Почта', 'Mail'), tr('Задания', 'Quests'), tr('Помощь', 'Tutorial'),
    tr('Получить предметы', 'Claim items'), tr('Подарок', 'Gift')]
  for (const [i, btn] of buttons.entries()) {
    const x = 1 + 34 * i
    const s = state(p, x, 47, 32, 32)
    const suffix = s === 2 ? 'Down' : s === 1 ? 'Over' : bright ? 'Light' : ''
    const stem = i < 2 && s === 1 ? btn.toLowerCase() : btn
    const mode = i < 3 ? suffix.toLowerCase() : suffix
    p.put('ConsoleBtn.' + stem + (mode ? '_' + mode : ''), x, 47, 'chat')
    if (s) p.tooltip((u, v) => p.label(titles[i]!, u + 8, v + 18, gold), 136, 28)
  }
}

function menuBar(p: Painter) {
  p.hit('move', 0, 0, 170, 92)
  rail(p, 0, 0, 92)
  p.box('Windows.Windows_DF_Small_Vertical_Bg', 15, -2, 155, 96)
  p.box('Divider.Divider_DF_Ver', 20, 45, 148, 2)
  const menus = ['Character', 'Inventory', 'Action', 'Skill', 'Quest', 'Clan', 'Map', 'SystemMenu']
  const captions = [tr('Персонаж', 'Character'), tr('Инвентарь', 'Inventory'), tr('Действия', 'Actions'),
    tr('Умения', 'Skills'), tr('Задания', 'Quests'), tr('Клан', 'Clan'), tr('Карта', 'Map'), tr('Меню', 'Menu')]
  for (const [i, key] of menus.entries()) {
    const x = 21 + i % 4 * 37, y = i < 4 ? 6 : 53
    const s = state(p, x, y, 36, 36)
    p.cut('Icon.Icon_DF_MenuWnd_' + key + ['', '_Over', '_Down'][s], x, y, 36, 36)
    if (s) p.tooltip((u, v) => p.label(captions[i]!, u + 8, v + 18, gold), 112, 28)
  }
}

// The same window also has an independent 32px minimized emblem. The
// native icons are preserved; their border and hot state follow Controls.
function minimized(p: Painter) {
  const keys = ['Inventory', 'MacroList', 'MacroEdit', 'Minimap', 'Pet', 'herochat']
  const text = [tr('Инвентарь', 'Inventory'), tr('Список макросов', 'Macro list'), tr('Редактор макросов', 'Macro editor'),
    tr('Карта мира', 'World map'), tr('Питомец', 'Pet'), tr('Канал альянса', 'Alliance channel')]
  for (const [i, key] of keys.entries()) {
    const x = i * 34
    const s = state(p, x, 0, 32, 32)
    p.put('Icon.Icon_df_Min_' + key + ['', '_Over', '_Down'][s], x, 0)
    if (s) p.tooltip((u, v) => p.label(text[i]!, u + 8, v + 18, gold), 134, 28)
  }
}

export function desktopRewards(p: Painter) {
  const right = desktop.width - 170, bottom = desktop.height - 92
  p.layer('reward-clock', desktop.width - 184 - 165, 0, 165, 69, () => timer(p))
  p.layer('notifications', right, bottom - 40, 170, 38, () => notifications(p, true))
  p.layer('menu-strip', right, bottom, 170, 92, () => menuBar(p))
}

export function rewards(p: Painter) {
  p.layer('attendance', 12, 82, 650, 385, () => attendance(p))
  p.layer('reward-clock', 704, 134, 165, 69, () => timer(p))
  p.layer('notifications', 700, 220, 170, 80, () => notifications(p))
  p.layer('menu-strip', 700, 322, 170, 92, () => menuBar(p))
  p.layer('minimized', 684, 428, 202, 32, () => minimized(p))
}
