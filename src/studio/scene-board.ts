import samples from '../../assets/theme/board/samples.json' with { type: 'json' }
import { locale, tr } from './i18n.ts'
import { artwork, gold, white, type ScenePainter as Painter } from './scene-draw.ts'
import { sliderThumb, state } from './scene-controls.ts'

// BoardWnd.HtmlViewer @158261: (4,57), 776×515, relative to the
// (8,10) client. Calibrated to the stock Scryde board with origin (5,-3)
// in the 809×596 capture. Only the BBS content scrolls, not the native tabs.
const viewer = { x: 12, y: 67, w: 776, h: 515, bottom: 573, thumb: 414 }
const asset = (key: keyof typeof samples) => artwork('board:' + key, samples[key])
const pageKey = (id: number) => 'page' + id

export function boardTabs() {
  return [tr('Главная', 'Home'), tr('Задания', 'Missions'), tr('Регион', 'Region'),
    tr('Клан', 'Clan'), tr('Друзья', 'Friends'), tr('Новости', 'News')]
}

// Local destinations are previews of window types, never server commands.
type Link = {
  text: string
  top: number
  destination: number | 'buffs' | 'services' | 'shop'
  color?: 'red' | 'purple'
}
export function boardNavigation(): Link[] {
  return [
    { text: tr('Главная', 'Home'), top: 112, destination: 0 },
    { text: tr('Кузница', 'Forge'), top: 148, destination: 'shop' },
    { text: tr('Баффер', 'Buffer'), top: 180, destination: 'buffs' },
    { text: tr('Сервисы', 'Services'), top: 212, destination: 'services' },
    { text: tr('Дион [ОБТ]', 'Dion [OBT]'), top: 249, destination: 1, color: 'red' },
    { text: tr('Магазины [ОБТ]', 'Shops [OBT]'), top: 281, destination: 'shop', color: 'red' },
    { text: tr('LVL UP [ОБТ]', 'LVL UP [OBT]'), top: 313, destination: 'services', color: 'red' },
    { text: tr('Профессия [ОБТ]', 'Class [OBT]'), top: 345, destination: 4, color: 'red' },
    { text: tr('PvP Арена [RED]', 'PvP Arena [RED]'), top: 376, destination: 5, color: 'purple' },
    { text: tr('PvP Арена [BLUE]', 'PvP Arena [BLUE]'), top: 408, destination: 5, color: 'purple' },
    { text: tr('Авто-CP', 'Auto-CP'), top: 444, destination: 'services' },
    { text: tr('Академия', 'Academy'), top: 480, destination: 8 },
    { text: tr('Рейтинг', 'Ranking'), top: 516, destination: 5 },
    { text: tr('Боссы', 'Bosses'), top: 548, destination: 1 },
  ]
}

function button(p: Painter, title: string, x: number, y: number, w: number, h: number, page: number,
  kind: 'red' | 'purple' | 'gold' | 'default' = 'default', selected = false) {
  const top = Math.max(y, viewer.y), bottom = Math.min(y + h, viewer.bottom)
  if (bottom <= top) return
  const s = state(p, x, top, w, bottom - top, pageKey(page))
  const variant = s || Number(selected)
  if (kind === 'default') {
    p.box('Button.Button_DF' + ['', '_Over', '_Click'][variant], x, y, w, h)
  } else {
    const path = kind === 'red' ? 'Color.RedButton_DF' : kind === 'purple' ? 'Button.PurpleButton_DF' : 'GoldButton.GoldButton_DF'
    const suffix = kind === 'gold' ? ['', '_over', '_down'] : ['', '_Over', '_Down']
    p.box(path + suffix[variant], x, y, w, h, 'community')
  }
  p.label(title, x + Math.floor(w / 2), y + Math.floor(h / 2) + 4 + Number(s === 2), variant ? gold : white, 'center')
}

function navigation(p: Painter, items: Link[], page: number, offset: number) {
  p.box('frame.Windows_DF_Drawer_Bg', 16, 108 - offset, 138, 469, 'community')
  for (const [i, { top, text, color }] of items.entries()) {
    const h = color === 'red' ? 26 : color === 'purple' ? 28 : 27
    button(p, text, color ? 20 : 19, top - offset, color ? 128 : 130, h, i, color, i === page && page !== 0)
  }
}

function chapter(p: Painter, offset: number, news: number) {
  const second = (p.count('nextChapter') + p.count('prevChapter')) % 2 !== 0
  const y = 112 - offset
  p.ctx.drawImage(asset(second ? 'chapter2' : 'chapter1'), 175, y)
  if (locale() === 'en') p.ctx.drawImage(asset(second ? 'en2' : 'en1'), 175, y)
  // The arrows are the 16×32 L2UI_CT1_CN ornaments, not the larger
  // L2UI_SCRYDE gold shop arrows. They are outside the write profile.
  for (const [x, key, idle, over] of [[188, 'prevChapter', 'left', 'left_over'],
    [737, 'nextChapter', 'right', 'right_over']] as const) {
    const s = state(p, x, y + 84, 16, 32, key)
    p.ctx.drawImage(asset(s ? over : idle), x, y + 84 + Number(s === 2))
  }
  if (!second) {
    p.box('frame.cb_frame', 596, y + 4, 167, 69, 'community')
    p.label(tr('Цель главы: Топ B-Grade', 'Chapter goal: Top B-grade'), 679, y + 21, '#FFE0A7', 'center')
    for (const [i, key] of (['goal0', 'goal1', 'goal2', 'goal3'] as const).entries()) {
      // The BBS draws only the 30×30 interior, unlike a 32×32 shortcut.
      p.ctx.drawImage(asset(key), 1, 1, 30, 30, 610 + 36 * i, y + 33, 30, 30)
    }
  }
  button(p, tr('Узнать больше', 'Learn more'), 395, y + 146, 150, 31, news)
}

function links(p: Painter, offset: number) {
  const products = [
    ['pa', 178, tr('Премиум Аккаунт', 'Premium Account'), 3],
    ['silver', 327, tr('Серебряная Лавка', 'Silver Shop'), 5],
    ['pets', 477, tr('Витаминные Петы', 'Vitamin Pets'), 5],
    ['shop', 625, tr('Аксессуары', 'Accessories'), 5],
  ] as const
  for (const [key, x, title, page] of products) {
    p.ctx.drawImage(asset(key), x, 313 - offset)
    p.hit('action', x, 313 - offset, 138, 102, pageKey(page))
    button(p, title, x - 3, (key === 'shop' ? 415 : 416) - offset, key === 'shop' ? 145 : 144, 31, page)
  }
  p.ctx.drawImage(asset(locale() === 'en' ? 'promotionEn' : 'promotion'), 176, 451 - offset)
  button(p, tr('Получить!', 'Claim!'), 536, 506 - offset, 148, 32, 5, 'gold')
}

export function boardHome(p: Painter, title: string, items: Link[], page: number) {
  const { x, y, w, h, bottom, thumb } = viewer
  // Keep the native thumb but stop at the end of the locally available
  // links. The remote portion below the fold is not a blank extra page.
  const max = items.at(-1)!.top + 27 + 12 - bottom
  const offset = page ? 0 : p.scrollArea('home', x, y, w, h, max, 7)
  p.ctx.save()
  p.ctx.beginPath()
  p.ctx.rect(x, y, w - 15, bottom - y)
  p.ctx.clip()
  navigation(p, items, page, offset)
  if (!page) {
    p.label(title, 471, 102 - offset, '#FFE1A8', 'center', 21)
    chapter(p, offset, items.length + 4)
    links(p, offset)
  }
  p.ctx.restore()
  if (!page) {
    const left = x + w - 15
    sliderThumb(p, left, y + 15 + Math.round(offset * (h - 30 - thumb) / max), thumb)
    p.scrollBar('home', left, y, h, thumb)
  }
}
