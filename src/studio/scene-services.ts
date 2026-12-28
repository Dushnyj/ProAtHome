import { tr } from './i18n.ts'
import { gold, white, type ScenePainter as Painter } from './scene-draw.ts'
import { state } from './scene-controls.ts'
import { rail } from './scene-game.ts'

const lower = ['', '_over', '_down'] as const
export const communityLayout = {
  BoardWnd: [157804, 784, 578],
  ScrydeServicesDrawerWnd: [1382487, 180, 158],
  ScrydeServicesWnd: [1386998, 196, 26],
} as const

// Native string IDs 5021, 5142, 5140, 5141, 5145, 5144, 5614 and 5139.
export function serviceNames() {
  return [
    tr('Личный Кабинет', 'Personal Area'), tr('Поиск Группы', 'Party Matching'),
    tr('Мастер Атрибутов', 'Attribute Master'), tr('Аугментация', 'Augmentation'),
    tr('Саб-классы', 'Subclasses'), tr('Калькулятор', 'Calculator'),
    tr('Профили Панелей', 'Panel Profiles'), tr('Панель Управления', 'Control Panel'),
  ]
}

function serviceKey(p: Painter, index: number, x: number, y: number, selected: number) {
  const s = state(p, x, y, 180, 22, 'service' + index)
  p.box('ScrydeServicesWnd.HtmlWnd_BTN01' + lower[s], x, y, 180, 22, 'vitality')
  if (selected === index || s === 1) p.cut('ScrydeServicesWnd.ServiceBtnGlow', x, y - 2, 180, 26, 'vitality')
  p.label(serviceNames()[index]!, x + 90, y + 15 + Number(s === 2), selected === index ? gold : white, 'center')
}

export function serviceDrawer(p: Painter, x: number, y: number, selected: number, overview: boolean) {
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
