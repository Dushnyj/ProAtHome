import { gold, white, type ScenePainter as Painter } from './scene-draw.ts'
import { rail, shortcut, shortcutButton } from './scene-game.ts'
import { state } from './scene-controls.ts'
import { tr } from './i18n.ts'

export const extraLayout = {
  ExtraShortcutWnd_10_A: [1506376, 38, 494],
  ExtraShortcutWnd_10_B: [1514073, 494, 38],
  ExtraShortcutWnd_10_C: [1521772, 272, 76],
  ExtraShortcutWnd_10_D: [1529472, 198, 114],
  ExtraShortcutWnd_10_E: [1537445, 76, 272],
  ExtraShortcutWnd_11_A: [1545143, 38, 494],
  ExtraShortcutWnd_11_B: [1552840, 494, 38],
  ExtraShortcutWnd_11_C: [1560539, 272, 76],
  ExtraShortcutWnd_11_D: [1568239, 198, 114],
  ExtraShortcutWnd_11_E: [1576212, 76, 272],
  ExtraShortcutWnd_12_A: [1583910, 38, 494],
  ExtraShortcutWnd_12_B: [1591607, 494, 38],
  ExtraShortcutWnd_12_C: [1599306, 272, 76],
  ExtraShortcutWnd_12_D: [1607006, 198, 114],
  ExtraShortcutWnd_12_E: [1614979, 76, 272],
  FlightShipCtrlWnd: [413634, 506, 142],
  FlightTransformCtrlWnd: [429300, 506, 46],
} as const

const small = 'Windows.Windows_DF_Small'
const ship = 'FlightShipCtrlWnd.FlightShipCtrlWnd_DF_'
const df = 'ShortcutWnd.ShortcutWnd_DF_'

const layouts = ['A', 'B', 'C', 'D', 'E'] as const
export function extraMode(index: 0 | 1 | 2, turn: number) {
  const page = ([10, 11, 12] as const)[index]
  const mode = layouts[([0, 2, 3][index]! + turn) % layouts.length]!
  const [, w, h] = extraLayout[`ExtraShortcutWnd_${page}_${mode}`]
  const vertical = mode === 'A' || mode === 'E'
  const lanes = (vertical ? w : h) / 38
  const perLane = 12 / lanes
  function slot(i: number): [number, number] {
    const along = 35 + (i % perLane) * 37
    const across = 2 + Math.floor(i / perLane) * 38
    return vertical ? [across, along] : [along, across]
  }
  return { w, h, vertical, lanes, slot, page }
}

function detached(p: Painter, index: number, layout: ReturnType<typeof extraMode>, left: number, top: number) {
  const id = 'strip' + index
  const { w, h, vertical, lanes } = layout
  p.layer(id, left, top, w, h, () => {
    p.hit('move', 0, 0, w, h)
    if (vertical) {
      p.box(small + '_Bg', -2, 15, w + 4, h - 14)
      p.box(df + 'NumberGroupBox', 0, 15, w, 17)
      if (lanes === 1) p.cut(df + 'SlotGroupBoxV', 0, 183, 38, 145, 'vitality')
      else p.box(df + 'SlotGroupLineV', 37, 35, 2, 219, 'vitality')
      shortcutButton(p, 'Left', 1, 16, 'page-')
      shortcutButton(p, 'Right', 23, 16, 'page+')
    } else {
      p.box(small + '_Vertical_Bg', 15, -2, w - 14, h + 4)
      p.box(df + 'NumberGroupBox', 15, 0, 17, h)
      if (lanes === 1) p.cut(df + 'SlotGroupBox', 183, 0, 145, 38, 'vitality')
      for (let lane = 1; lane < lanes; lane++)
        p.box(df + 'SlotGroupLine', 35, 38 * lane - 1, w - 53, 2, 'vitality')
      shortcutButton(p, 'Up', 16, 1, 'page+')
      shortcutButton(p, 'Down', 16, 23, 'page-')
    }
    rail(p, 0, 0, vertical ? w : h, vertical)
    const page = ((index + p.count('page+') - p.count('page-')) % 3 + 3) % 3
    p.label(String(page + 10), vertical ? 19 : 23, vertical ? 28 : 23, white, 'center', 10)
    const x = vertical ? 2 : w - 16, y = h - 16
    const s = state(p, x, y, 15, 15, 'turn')
    p.cut('ShortcutWnd.Rotate' + ['', '_over', '_down'][s], x, y, 15, 15, 'vitality')
    if (s) p.tooltip((u, v) => p.label(tr('Повернуть', 'Rotate'), u + 8, v + 18, gold), 92, 28)
    for (let i = 0; i < 12; i++) {
      shortcut(p, ...layout.slot(i), page + 1, i, false)
    }
  })
}

let wheel: HTMLCanvasElement | undefined
function steer(p: Painter) {
  const ctx = p.ctx
  const source = p.get(ship + 'SteerCtrl')!
  const mask = p.get(ship + 'SteerCtrl_Mask')!
  const level = Math.max(0, Math.min(20, 10 + p.count('up') - p.count('down')))
  p.put(ship + 'SteerCtrl_Bg', 16, 51)
  wheel ??= document.createElement('canvas')
  if (wheel.width !== 256 || wheel.height !== 256) wheel.width = wheel.height = 256
  const g = wheel.getContext('2d')!
  g.clearRect(0, 0, 256, 256)
  g.save()
  g.translate(128, 128)
  g.rotate((level - 10) * Math.PI / 12)
  g.drawImage(source, -128, -128)
  g.restore()
  g.globalCompositeOperation = 'destination-in'
  g.drawImage(mask, 0, 0)
  g.globalCompositeOperation = 'source-over'
  ctx.drawImage(wheel, 10, -11)
  p.put(ship + 'AltitudeInfo_Shadow', 10, -11)
  p.put(ship + 'AltitudeInfo_Bg', 10, -11)
  p.label(tr('Высота', 'Altitude'), 138, 96, gold, 'center')
  p.label(String(level * 50), 138, 117, white, 'center')
  const up = state(p, 103, 106, 15, 15, 'up')
  const down = state(p, 157, 106, 15, 15, 'down')
  p.cut('Button.Button_DF_Up' + ['', '_Over', '_Down'][up], 103, 106, 15, 15)
  p.cut(['Button.DownButton', 'Button.downbutton_over', 'Button.downbutton_down'][down]!, 157, 106, 15, 15, 'chat')
}

function flight(p: Painter, airborne: boolean) {
  const top = airborne ? 50 : 0, h = airborne ? 92 : 46
  const locked = p.count('lock') % 2 !== 0
  if (!locked) p.hit('move', 0, top, 506, h)
  rail(p, 0, top, h)
  p.box(small + '_Vertical_Bg', 15, top - 2, 492, h + 4)
  const page = ((p.count('next') - p.count('prev')) % 3 + 3) % 3
  const lockY = top + (airborne ? 48 : 25)
  const s = state(p, 492, lockY, 15, 15, 'lock')
  p.cut('ShortcutWnd.joypad_' + (locked ? 'lock' : 'unlock') + ['', '_over', '_down'][s], 492, lockY, 15, 15, 'chat')
  if (airborne) steer(p)
  else {
    p.box(df + 'NumberGroupBox', 15, 0, 17, 47)
    p.label(String(page + 1), 24, 28, white, 'center')
    for (const [action, y] of [['next', 1], ['prev', 32]] as const) {
      const mode = state(p, 17, y, 14, 14, action)
      p.cut('ShortcutWnd.shortcut_' + action + 'v' + ['', '_over', '_down'][mode], 17, y, 14, 14, 'chat')
    }
  }
  for (let i = 0; i < 12; i++) {
    // FlightShipCtrl: staggered six-column grid. FlightTransformCtrl:
    // two 5px breaks after F4 and F8 rather than stretching one sheet.
    const x = airborne ? [266, 303, 341, 378, 415, 452][i % 6]! : 35 + 37 * i + 5 * Math.floor(i / 4)
    const y = airborne ? top + 11 + 37 * Math.floor(i / 6) : 7
    p.cut('ItemWindow.ItemWindow_DF_Slotbox_2x2', x, y, 36, 36)
    shortcut(p, x + 1, y + 1, airborne ? 2 : page + 1, i, true)
  }
}

export function flightBars(p: Painter) {
  p.layer('ship', 197, 138, 507, 142, () => flight(p, true))
  p.layer('transform', 197, 335, 507, 46, () => flight(p, false))
}

export function extraPanels(p: Painter) {
  // Keep the three independent bars disjoint while cycling their five native shapes.
  const list = ([0, 1, 2] as const).map(i => extraMode(i, p.options.actions?.get('strip' + i + ':turn') ?? 0))
  const across = list.filter(b => !b.vertical)
  const down = list.filter(b => b.vertical)
  const column = Math.max(0, ...across.map(b => b.w))
  const gap = 20
  const stripe = down.reduce((s, b) => s + b.w + gap, 0)
  let x = Math.floor((900 - stripe - column + (column ? 0 : gap)) / 2)
  let y = Math.floor((550 - across.reduce((s, b) => s + b.h + gap, 0) + gap) / 2)
  const center = x + stripe + column / 2
  for (const [i, bar] of list.entries()) {
    if (bar.vertical) {
      detached(p, i, bar, x, (550 - bar.h) / 2)
      x += bar.w + gap
    } else {
      detached(p, i, bar, center - bar.w / 2, y)
      y += bar.h + gap
    }
  }
}
