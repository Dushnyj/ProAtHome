import atlas from '../../assets/theme/world.json' with { type: 'json' }
import { gold, grey, white, type ScenePainter as Painter } from './scene-draw.ts'
import { tr } from './i18n.ts'
import { state, tabLine } from './scene-controls.ts'

// Client rectangles and XDAT offsets. The small map's MinimapBox starts at
// (-8,28) in client coordinates. Its child Minimap starts at (14,30).
export const mapLayout = {
  MinimapWnd: [838123, 338, 423],
  MinimapWnd_Expand: [845175, 800, 600],
  MiniMapDrawerWnd: [835233, 350, 399],
} as const

let terrain: HTMLImageElement[] | undefined
let loading: Promise<void> | undefined
export function prepareMap() {
  // One decoded terrain per continent shared by both halves of a comparison.
  return loading ??= Promise.all([atlas.gracia, atlas.aden].map(async src => {
    const image = new Image()
    image.src = src
    await image.decode()
    return image
  })).then(images => { terrain = images }).catch(error => {
    loading = undefined
    throw error
  })
}

const lands = () => [tr('Грация', 'Gracia'), tr('Аден', 'Aden')]
const locations = () => [
  [tr('База Альянса', 'Alliance Base'), tr('Семя Бессмертия', 'Seed of Infinity'), tr('Семя Разрушения', 'Seed of Destruction')],
  [tr('Гиран', 'Giran'), tr('Аден', 'Aden'), tr('Орен', 'Oren')],
]
const points = [
  [[.70, .895], [.915, .78], [.468, .974]],
  [[.618, .778], [.785, .548], [.625, .603]],
] as const

function surface(p: Painter, land: number, x: number, y: number, w: number, h: number, large: boolean) {
  const img = terrain?.[land]
  const focus = p.chosen('focus', 3)
  const pin = points[land]![focus]!
  const zoom = (p.count('zoom') % 3 + 3) % 3
  const key = 'terrain-' + land + '-' + focus
  const shift = p.options.offsets.get('world:' + key)
  // TexMapStroke is a backing frame, not an overlay across the terrain.
  p.box('GroupBox.GroupBox_DF', x - 1, y - 1, w + 2, h + 2)
  p.hit('move', x, y, w, h, key)
  if (img) {
    const scale = Math.max([1, .7, 1.6][zoom]!, w / img.width, h / img.height)
    const spanX = w / scale, spanY = h / scale
    const sx = Math.max(0, Math.min(img.width - spanX, pin[0] * img.width - spanX / 2 - (shift?.x ?? 0) / scale))
    const sy = Math.max(0, Math.min(img.height - spanY, pin[1] * img.height - spanY / 2 - (shift?.y ?? 0) / scale))
    const ctx = p.ctx
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(img, sx, sy, spanX, spanY, x, y, w, h)
    ctx.imageSmoothingEnabled = false
    for (const [i, pt] of points[land]!.entries()) {
      const px = x + Math.round((pt[0] * img.width - sx) * scale)
      const py = y + Math.round((pt[1] * img.height - sy) * scale)
      if (i === 0) p.cut('Minimap.minimap_party', px - 8, py - 8, 16, 16, 'chat')
      if (i === focus) p.cut('Minimap.mapicon_mark', px - 2, py - 25, 32, 32, 'chat')
    }
    ctx.restore()
  }
  p.ctx.drawImage(p.get('Misc.MISC_DF_INNERSHADOW')!, x, y, w, h)
  p.ctx.drawImage(p.get('Minimap.mapshadow', 'chat')!, 0, 0, 326, 23, x, y + h - 23, w, 23)
  const day = p.count('time') % 2 === 0
  p.hit('action', x + 5, y + 4, 25, 25, 'time')
  p.cut('Minimap.map_' + (day ? 'Sun' : 'Moon'), x + 5, y + 4, 25, 25, 'chat')
  p.label(day ? '12:30' : '00:30', x + 33, y + 20)
  p.label(locations()[land]![focus]!, x + 9, y + h - 6, white)
  const bx = x + w - 39, by = y + h - 38
  const s = state(p, bx, by, 32, 32, 'zoom')
  const more = zoom === 1
  if (large) {
    p.cut('Minimap.mapbutton_zoom' + (more ? 'in' : 'out') + ['1', '1_over', '2'][s], bx, by, 32, 32, 'chat')
  } else {
    p.cut('Minimap.MiniMap_DF_' + (more ? 'Plus' : 'Minus') + 'Btn_Blue' + ['', '_Over', '_Down'][s], bx, by, 32, 32)
  }
}

export function world(p: Painter) {
  const large = !!((p.options.actions?.get('world:expand') ?? 0) % 2)
  const drawer = !large && !!((p.options.actions?.get('world:guide') ?? 0) % 2)
  const [, cw, ch] = large ? mapLayout.MinimapWnd_Expand : mapLayout.MinimapWnd
  const w = cw + 16, h = ch + 17
  const width = w + (drawer ? 348 : 0)
  p.layer('world', Math.floor((900 - width) / 2), Math.floor((550 - h) / 2), width, h, () => {
    p.pane(w, h, tr('Карта мира', 'World map'), true, true, 'darker')
    const land = p.chosen('continent', 2, 1)
    const tabWidth = large ? 198 : 105
    const first = 16, top = 41
    p.box('tab.Tab_DF_bg', 8, top, large ? 798 : 339, large ? 567 : 362)
    tabLine(p, first + tabWidth * 2, top, large ? 382 : 118)
    for (const [i, name] of lands().entries()) {
      const x = first + i * tabWidth
      const over = p.hit('action', x, top, tabWidth, 23, 'continent' + i)
      p.box('tab.Tab_DF_Tab_' + (i === land ? 'Selected' : 'Unselected' + (over ? '_Over' : '')), x, top, tabWidth, 23)
      p.label(name, x + Math.floor(tabWidth / 2), top + 15, i === land ? white : grey, 'center')
    }
    const sw = large ? 788 : 326, sh = large ? 495 : 327
    surface(p, land, 14, 68, sw, sh, large)
    const bx = large ? 560 : 15, by = large ? 581 : 402
    p.button(tr('Я', 'My position'), bx, by, 81, 'focus0', undefined, true)
    p.button(tr('Группа', 'Party'), bx + 81, by, 81, 'focus1', undefined, true)
    if (!large) {
      p.button(tr('Метка', 'Marker'), bx + 162, by, 81, 'focus2', undefined, true)
      p.button(tr('Поиск', 'Search'), 257, 38, 82, 'guide', undefined, true)
    } else {
      p.label(tr('Местоположение', 'Location'), 22, 590, grey)
      p.label(locations()[land]![p.chosen('focus', 3)]!, 150, 590, gold)
    }
    p.button(large ? tr('Свернуть', 'Collapse') : tr('Расширить', 'Expand'),
      bx + (large ? 162 : 243), by, 81, 'expand', undefined, true)
    if (!drawer) return
    const x = w - 1, y = 37
    p.box('Windows.Windows_DF_Drawer_Bg', x, y, 350, 399)
    p.box('tab.Tab_DF_bg', x + 3, y + 5, 342, 361)
    p.tabs([tr('Локации', 'Locations'), tr('Группа', 'Party'), tr('Метки', 'Markers')], x + 11, y + 5, 279)
    p.box('GroupBox.GroupBox_DF', x + 9, y + 32, 330, 328)
    p.box('ListCtrl.ListCTRL_DF_Title', x + 10, y + 32, 328, 19)
    p.label(tr('Название', 'Name'), x + 19, y + 46)
    const category = p.chosen('tab', 3)
    const places = locations()[land]!
    const names = [places, ['MoonCat', 'Selene', 'Noctis'], [places[2]!]][category]!
    for (const [i, text] of names.entries()) {
      const yy = y + 54 + i * 21, id = category === 2 ? 2 : i
      if (p.hit('action', x + 11, yy, 326, 20, 'focus' + id) || p.chosen('focus', 3) === id)
        p.box('ListCtrl.ListCtrl_DF_Highlight', x + 11, yy, 326, 20)
      p.label(text, x + 19, yy + 14)
    }
    p.button(tr('Закрыть', 'Close'), x + 134, y + 365, 81, 'guide', undefined, true)
  })
}
