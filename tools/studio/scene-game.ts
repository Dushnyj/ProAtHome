import { strips } from '../../src/bars/profile.ts'
import type { Group, Stat } from '../../src/bars/settings.ts'
import { vitalityTiles } from '../../src/bars/vitality-render.ts'
import { tr } from './i18n.ts'
import { artwork, cyan, emblem, gold, grey, icon, slice, type Icon, type ScenePainter, type SlotVisual, white } from './scene-draw.ts'
import { autoShotLayout, radarButtons, radarView, shortcutLayout, status } from './game-geometry.ts'
import { desktop } from './scene-layout.ts'
import hud from '../../assets/theme/hud-samples.json' with { type: 'json' }

const sample = (name: keyof typeof hud.items) => artwork('hud:' + name, hud.items[name])

const digits = '0123456789HMP/%,C:Exp'
const stripStarts = new Map(strips.map((t, i) => [t.group + t.stat, i - i % 3]))
export function gaugeText(p: ScenePainter, value: string, x: number, y: number) {
  const sprite = emblem('numbers', 256, 16)
  for (const c of value) {
    // The font sheet has no period. Its colon contains the same baseline
    // dot and outline; do not address a negative sprite for EN percentages.
    if (c === '.') p.ctx.drawImage(sprite, digits.indexOf(':') * 8, 6, 8, 5, x, y + 7, 8, 5)
    else p.ctx.drawImage(sprite, digits.indexOf(c) * 8, 0, 8, 13, x, y, 8, 13)
    x += 8
  }
}

// The atlas uses padded power-of-two allocations, not the widget heights.
// Do not squash the whole bitmap or let padding overlap the following bar.
const meterHeights = { main: 12, party: 7, compact: 5, pet: 4 }
function gauge(p: ScenePainter, group: Group, stat: Stat, x: number, y: number, width: number, current: number, max: number, percent = false) {
  const index = stripStarts.get(group + stat)!
  const draw = (track: boolean, w: number) => {
    for (let k = 0; k < 3; k++) {
      const strip = strips[index + k]!
      const side = group === 'main' && stat === 'exp' && k !== 1 ? '_LifeForce_bg' : '_bg'
      const name = track ? strip.path.replace(/_[^_]+$/, last => side + last) : strip.path
      const tile = p.get(name)
      const dx = x + (k === 0 ? 0 : k === 1 ? 4 : w - 4), dw = k === 1 ? w - 8 : 4
      const h = meterHeights[group]
      if (tile && dw > 0) p.ctx.drawImage(tile, 0, 0, 4, h, dx, y, dw, h)
    }
  }
  draw(true, width)
  if (current > 0) draw(false, Math.max(8, Math.round(width * current / max)))
  if (group !== 'main') return
  const label = percent ? (100 * current / max).toFixed(2).replace('.', tr(',', '.')) + '%' : current + '/' + max
  const dx = percent ? (width - label.length * 8) / 2 : (width - 8) / 2 - label.indexOf('/') * 8
  gaugeText(p, label, x + Math.floor(dx), y)
}

const states = (path: string, capital = false) =>
  [path, path + (capital ? '_Over' : '_over'), path + (capital ? '_Down' : '_down')] as const
// Native control dimensions, not the padded dimensions of the UTX allocation.
// The target's close key is CH3 FrameCtrl, unlike the large window close key.
const faces = {
  ctClose: ['chat', 15, 15, ['FRAMECTRL.FrameCloseBtn', 'FRAMECTRL.frameclosebtn_over', 'FRAMECTRL.FrameCloseOnBtn']],
  expandH: ['chat', 14, 14, states('ShortcutWnd.shortcut_expand')],
  expandV: ['chat', 16, 14, states('ShortcutWnd.shortcut_expandv')],
  minimizeH: ['chat', 14, 14, states('ShortcutWnd.shortcut_minimize')],
  minimizeV: ['chat', 16, 14, states('ShortcutWnd.shortcut_minimizev')],
  partyCompact: ['chat', 13, 14, states('PARTYWND.party_Optionbutton')],
  partyPet: ['bars', 13, 14, states('Icon.Icon_DF_PetButton', true)],
  partyPing: ['vitality', 26, 16, states('PartyWnd.PingMembersBtn')],
  premium: ['vitality', 16, 16, states('StatusWnd.PremiumBtn')],
  recommend: ['bars', 20, 20, states('RadarMap.Radarmap_DF_RecommendBonusBtn', true)],
  stream: ['vitality', 20, 20, ['RadarMap.StreamBtn_anim01', 'RadarMap.StreamBtn_over', 'RadarMap.StreamBtn_down']],
} as const

function face(p: ScenePainter, active: boolean, name: keyof typeof faces, x: number, y: number) {
  const [file, width, height, paths] = faces[name]
  const frame = (p.options.frame ?? 0) % 2
  const path = active ? paths[p.options.pressed ? 2 : 1] : p.options.frame === undefined ? paths[0] :
    name === 'stream' ? 'RadarMap.StreamBtn_anim0' + (frame + 1) :
    name === 'premium' ? 'StatusWnd.PremiumBtn_anim0' + (frame + 1) : paths[0]
  p.cut(path, x, y, width, height, file)
}

function buffButton(p: ScenePainter, y: number, mode: 'party' | 'compact' | 'personal') {
  const full = mode === 'party'
  const height = full ? 16 : 12
  const hover = p.hit('action', 2, y, 13, height, 'buffs')
  const step = (p.count('buffs') + (mode === 'personal' ? 1 : 0)) % (full ? 7 : 5)
  const path = 'PartyWnd.party_buffbutton' + (full ? 'Max_' : '_') + (step || 'off')
  p.cut(path, 2, y, 13, height, 'vitality')
  if (hover) p.tooltip((left, top) => p.label(tr('Вид эффектов', 'Effect display'), left + 9, top + 17, gold), 114, 27)
}

// The control's nominal bounds do not include the two-pixel chrome.
// In the 1900 × 1000 capture the first cap is at (7,29), the origin at (8,31).
export function rail(p: ScenePainter, x: number, y: number, height: number, horizontal = false) {
  if (horizontal) {
    p.put('Frames.Frame_DF_Hor_Small_Left', x - 2, y - 1)
    p.box('Frames.Frame_DF_Hor_Small_Tile', x + 6, y - 1, height - 12, 16)
    p.put('Frames.Frame_DF_Hor_Small_Right', x + height - 6, y - 1)
  } else {
    p.put('Frames.Frame_DF_Ver_Small_Top', x - 1, y - 2)
    p.box('Frames.Frame_DF_Ver_Small_Tile', x - 1, y + 6, 16, height - 12)
    p.put('Frames.Frame_DF_Ver_Small_Bottom', x - 1, y + height - 6)
  }
}
function smallFrame(p: ScenePainter, w: number, h: number) {
  p.hit('move', 0, 0, w, 20)
  p.hit('move', 0, 0, 16, h)
  rail(p, 0, 0, h)
  p.box('Windows.Windows_DF_Small_Vertical_SizeControl_Bg', 15, -2, w - 14, h + 4)
  const handle = p.over(w - 4, 5, 16, 16) ? 'ps_sizecontrol2_over' : 'ps_sizecontrol2'
  p.put('PlayerStatusWnd.' + handle, w - 4, 5, 'chat')
}

function player(p: ScenePainter, detailed: boolean) {
  const { width, height, meterX, meterY, meterWidth, expX, expY, expWidth, vitalityY } = status
  smallFrame(p, width, height)
  p.put('PlayerStatusWnd.ps_levelback', 19, 2, 'chat')
  p.label(detailed ? '85' : '60', 30, 14, grey, 'center')
  p.label('MoonCat', 45, 15)
  face(p, p.hit('action', width - 25, 4, 16, 16), 'premium', width - 25, 4)
  const amounts = detailed ? [[678, 3549], [10207, 12351], [5019, 5053]] as const :
    [[2172, 2172], [3870, 3870], [2711, 2711]] as const
  for (const [i, stat] of (['cp', 'hp', 'mp'] as const).entries()) {
    const [current, max] = amounts[i]!
    gauge(p, 'main', stat, meterX, meterY[i]!, meterWidth, current, max)
  }
  gauge(p, 'main', 'exp', expX, expY, expWidth, detailed ? 10000 : 1003, 10000, true)
  p.cut(vitalityTiles[7]!.path, meterX, expY, 9, 15, 'vitality')
  for (const first of [8, 0]) {
    for (let j = 0; j < 3; j++) {
      const tile = p.get(vitalityTiles[first + j]!.path, 'vitality')
      const offset = j === 0 ? 0 : j === 1 ? 4 : expWidth - 4
      if (tile) p.ctx.drawImage(tile, 0, 0, 4, 3, expX + offset, vitalityY, j === 1 ? expWidth - 8 : 4, 3)
    }
  }
}

function target(p: ScenePainter, expanded: boolean, detailed: boolean) {
  const h = expanded ? 89 : 54
  smallFrame(p, 235, h)
  face(p, p.hit('action', 1, 2, 14, 14, 'expand'), expanded ? 'expandH' : 'minimizeH', 1, 2)
  face(p, p.hit('close', 215, 2, 15, 15), 'ctClose', 215, 2)
  // ClassIconBox is moved by the client when the flag row is visible.
  const portraitY = expanded ? 7 : 4
  p.cut('TargetStatusWnd.TargetIcon_Frame', 18, portraitY, 46, 46, 'vitality')
  p.ctx.drawImage(detailed ? emblem('portrait', 64, 64) : sample('portrait'), 0, 0, 38, 38, 22, portraitY + 4, 38, 38)
  p.box('Divider.Divider_DF', 67, 5, 2, h - 10)
  const name = tr('Снежок', 'Snowball')
  p.label(name, 150, 16, white, 'center')
  const mark = detailed && p.get('@target')
  if (mark) {
    const delta = Math.ceil(p.ctx.measureText(name).width / 2) + 10
    for (const x of [150 - delta, 150 + delta]) p.ctx.drawImage(mark, x - 8, 5, 16, 16)
  }
  // The target script moves HP down into the second slot when CP is visible.
  gauge(p, 'main', 'cp', 72, 21, 157, 100, 100, true)
  gauge(p, 'main', 'hp', 72, 34, 157, 100, 100, true)
  if (!expanded) return
  p.cut('TargetStatusWnd.FlagIcon_Frame', 23, 56, 36, 22, 'vitality')
  p.ctx.drawImage(detailed ? emblem('flag', 32, 32) : sample('flag'), 0, 0, 32, 18, 25, 58, 32, 18)
  p.box('Divider.Divider_DF_Ver', 72, 49, 157, 2)
  p.label(tr('Клан', 'Clan'), 74, 65, grey)
  p.label(':', 106, 65)
  if (detailed) {
    p.ctx.drawImage(emblem('party', 16, 32), 0, 0, 16, 12, 113, 55, 16, 12)
    p.label('Luna', 131, 65, cyan)
  } else p.label(tr('Нет', 'None'), 116, 65, grey)
  p.label(tr('Алли', 'Ally'), 74, 81, grey)
  p.label(':', 106, 81)
  p.label(tr('Нет', 'None'), 116, 81, grey)
}

// TargetSkillsWnd @1728983 is a movable window, not part of the target
// frame. Preserve the 8px end texture's bevels and the unthemed blue fill.
function targetSkill(p: ScenePainter) {
  const locked = p.count('lock') % 2 !== 0
  if (!locked) p.hit('move', 0, 0, 236, 38)
  p.box('Windows.Windows_DF_Vertical_SizeControl_Bg', 0, 0, 236, 38, 'vitality')
  p.ctx.drawImage(icon('s1086'), 3, 3)
  p.label(tr('Ускорение', 'Haste'), 37, 15)
  const bed = p.get('TargetSkillsWnd.SkillProgress0_Bg', 'vitality')!
  const trim = p.get('TargetSkillsWnd.SkillProgress_Deco', 'vitality')!
  p.ctx.drawImage(bed, 0, 0, 8, 16, 37, 19, 193, 16)
  p.ctx.drawImage(icon('skillFill'), 0, 0, 8, 16, 37, 19, 126, 16)
  slice(p.ctx, trim, [3, 5, 8, 0, 0, 16], 37, 19, 193, 16)
  shortcutButton(p, locked ? 'Lock' : 'UnLock', 218, 2, 'lock')
}

function pet(p: ScenePainter) {
  smallFrame(p, 179, 58)
  buffButton(p, 3, 'personal')
  p.cut('PartyWnd.ps_levelback', 18, 1, 24, 20, 'vitality')
  p.label('80', 30, 14, grey, 'center')
  p.label(tr('Великий волк', 'Great Wolf'), 44, 16)
  gauge(p, 'main', 'hp', 19, 21, 154, 3540, 4320)
  gauge(p, 'main', 'mp', 19, 34, 154, 918, 1450)
  // Satiety is a third, independent gauge, not another HP strip.
  for (const [track, width] of [[true, 154], [false, 105]] as const) {
    for (const part of ['Left', 'Center', 'Right'] as const) {
      const x = part === 'Left' ? 19 : part === 'Right' ? 19 + width - 4 : 23
      const tile = track ? p.get('Gauges.Gauge_DF_Food_bg_' + part)! : icon(`food${part}`)
      p.ctx.drawImage(tile, 0, 0, 4, 7, x, 47, part === 'Center' ? width - 8 : 4, 7)
    }
  }
}

function party(p: ScenePainter, compact: boolean, count: number, offset = 0) {
  const group = compact ? 'compact' : 'party'
  const w = compact ? 60 : 165, h = compact ? 30 : 54
  const x = compact ? 35 : 19, y = compact ? 10 : 23, length = compact ? 35 : 155
  const pane = 'Windows.Windows_DF_Small_Vertical' + (compact ? '' : '_SizeControl') + '_Bg'
  const petShown = p.count('pet') % 2 === (compact || count === 2 ? 1 : 0)
  const step = h - 4
  const height = count * step + (petShown ? 18 : 0)
  p.hit('move', 0, offset, w + 15, height)
  rail(p, 0, offset, height)
  const role = emblem('party', 16, 32)
  for (let i = 0; i < count; i++) {
    const top = offset + step * i - 2
    p.box(pane, 15, top, w, h)
    if (compact) {
      p.ctx.drawImage(role, 0, 0, 16, 16, 20, top + 9, 11, 11)
    } else {
      p.ctx.drawImage(role, 0, 0, 16, 16, 20, top + 5, 16, 16)
      p.cut('PartyWnd.NewClassIconFrame', 19, top + 4, 18, 18, 'vitality')
      p.label(['Selene', 'Noctis', 'Astra'][i]!, 39, top + 18)
      // The layouts of PingIndicator and LevelBox intersect. Show the
      // requested readout in the same space rather than drawing both.
      if (p.count('latency') % 2) p.ctx.drawImage(icon('ping'), 146, top + 7)
      else {
        p.cut('PartyWnd.ps_levelback', 150, top + 3, 24, 20, 'vitality')
        p.label(String(85 - i), 162, top + 16, grey, 'center')
      }
    }
    const dy = meterHeights[group]
    gauge(p, group, 'cp', x, top + y, length, 36 + i * 29, 100)
    gauge(p, group, 'hp', x, top + y + dy, length, 81 - i * 6, 100)
    gauge(p, group, 'mp', x, top + y + 2 * dy, length, 71 + i * 11, 100)
  }
  buffButton(p, offset + 3, compact ? 'compact' : 'party')
  if (!compact) {
    face(p, p.hit('action', 2, offset + 20, 13, 14, 'compact'), 'partyCompact', 2, offset + 20)
    face(p, p.hit('action', 2, offset - 19, 26, 16, 'latency'), 'partyPing', 2, offset - 19)
  } else {
    const over = p.hit('action', 20, offset + 2, 11, 11, 'compact')
    // btnOption and ClassIcon have overlapping bounds in compact mode;
    // reveal the option on pointer entry without hiding the class at rest.
    if (p.over(15, offset, 20, 22)) {
      p.cut('Button.Button_DF_PartyOption2' + (over ? p.options.pressed ? '_Down' : '_Over' : ''), 20, offset + 2, 11, 11)
    }
  }
  const end = offset + count * step - 2
  face(p, p.hit('action', 2, end - 15, 13, 14, 'pet'), 'partyPet', 2, end - 15)
  if (!petShown) return
  p.box(pane + '_Darker', 15, end, w, 22)
  p.ctx.drawImage(icon('petMarker'), 20, end + 7)
  p.ctx.drawImage(icon('petMark'), 0, 0, 12, 9, 29, end + 7, 12, 9)
  gauge(p, 'pet', 'hp', compact ? 43 : 45, end + 7, compact ? 27 : 128, 92, 100)
  gauge(p, 'pet', 'mp', compact ? 43 : 45, end + 12, compact ? 27 : 128, 41, 100)
}

function effects(p: ScenePainter, x: number, y: number) {
  const mode = (p.options.actions?.get('buffs:buffs') ?? 0) % 5
  const source = p.options.effects ?? hud.effects
  const rows = mode === 4 ? [] : source.slice(0, Math.max(0, source.length - mode))
  const h = Math.max(28, rows.length * 26)
  const strips = rows.map((src, i) => ({ x: 15, y: i * 26, w: src.width / 25 * 26, h: 25 }))
  p.layer('buffs', x, y, 15, h, () => {
    p.hit('move', 0, 0, 15, h)
    for (const rect of strips) p.hit('move', rect.x, rect.y, rect.w, rect.h)
    rail(p, 0, 0, h)
    buffButton(p, 3, 'personal')
    for (const [row, src] of rows.entries()) {
      const strip = 'pixels' in src ? artwork('effects:' + row, src) : src
      for (let i = 0; i < strip.width / 25; i++) p.ctx.drawImage(strip, i * 25, 0, 25, 25, 15 + i * 26, row * 26, 25, 25)
    }
  }, strips)
}
// Horizontal distance from the left of the player window to the first effect icon.
export const effectOrigin = 200 + 15
export function personalHud(p: ScenePainter, x: number, y: number, detailed: boolean) {
  p.layer('player', x, y, 179, 80, () => player(p, detailed))
  effects(p, x + (detailed ? 179 : effectOrigin - 15), y - (detailed ? 58 : 0))
}
export function hudLayers(p: ScenePainter, detailed: boolean) {
  const x = detailed ? 115 : 0, y = detailed ? 138 : 0
  personalHud(p, x, y, detailed)
  const expanded = (p.options.actions?.get('target:expand') ?? 0) % 2 === 0
  p.layer('target', detailed ? 527 : 825, detailed ? y : 38, 235, expanded ? 89 : 54, () => target(p, expanded, detailed))
  if (!detailed) return
  p.layer('pet', 527, y + 102, 179, 58, () => pet(p))
  p.layer('target-skill', 527, y + 175, 236, 38, () => targetSkill(p))
  const compact = (p.options.actions?.get('party:compact') ?? 0) % 2 !== 0
  const count = 3
  p.layer('party', x, y + 83, compact ? 76 : 180, 19 + (compact ? 26 : 50) * count + 18, () => {
    party(p, compact, count, 19)
  })
  const full = (p.options.actions?.get('compact-party:compact') ?? 0) % 2 !== 0
  p.layer('compact-party', 326, y + 83, full ? 180 : 76, full ? 187 : 115, () => party(p, !full, 3, 19))
}

const radarKey = 'RadarMap.RadarMap_DF_'
let mapBuffer: HTMLCanvasElement | undefined
const optionChecked = (p: ScenePainter, key: string, detail: boolean) => {
  const count = (id: string) => p.options.actions?.get(id + ':' + key) ?? 0
  const initial = key === 'player' || (detail && key !== 'fix')
  return (count('radar') + count('radar-config')) % 2 === (initial ? 0 : 1)
}

// RadarMap_mask is an inverse alpha mask. It is not a vector circle:
// retain the native feathered edge and erase terrain only, not the frame.
function mapFace(p: ScenePainter, detail: boolean) {
  const { centerX: x, centerY: y, left, top } = radarView
  const fixed = optionChecked(p, 'fix', detail)
  const turn = fixed ? 0 : (p.options.rotation - (detail ? 0 : 90)) * Math.PI / 180
  if (!mapBuffer) {
    mapBuffer = document.createElement('canvas')
    mapBuffer.width = mapBuffer.height = 256
  }
  const map = mapBuffer.getContext('2d')!
  map.clearRect(0, 0, 256, 256)
  map.save()
  map.translate(128, 128)
  map.rotate(turn)
  map.scale(p.options.zoom, p.options.zoom)
  map.drawImage(icon('giran'), -128, -128)
  map.restore()
  // World offsets scale with zoom, marker sprites do not.
  for (const [u, v, id] of [[-36, -21, 'icn_monster'], [-31, -15, 'icn_monster'], [25, 28, 'icn_party'],
    [36, 23, 'icn_party'], [27, -29, 'iCN_Quest'], [-12, 31, 'icn_monster']] as const) {
    if (id === 'iCN_Quest' ? !detail : !optionChecked(p, id, detail)) continue
    const px = Math.round(p.options.zoom * (u * Math.cos(turn) - v * Math.sin(turn)))
    const py = Math.round(p.options.zoom * (u * Math.sin(turn) + v * Math.cos(turn)))
    map.drawImage(icon(id), 124 + px, 124 + py)
  }
  map.save()
  map.globalCompositeOperation = 'destination-out'
  map.drawImage(icon('radarMask'), 0, 0)
  map.restore()
  p.ctx.drawImage(mapBuffer, x - 128, y - 128)
  p.cut(radarKey + 'Highlight', left, top, 180, 180)
  p.ctx.save()
  p.ctx.translate(x, y)
  p.ctx.rotate(turn)
  p.cut(radarKey + 'Ring', -90, -90, 179, 179)
  p.ctx.restore()
  if (optionChecked(p, 'player', detail)) p.ctx.drawImage(icon('ICN_PC'), x - 16, y - 16)
  if (!fixed) p.hit('rotate', Math.round(x + 76 * Math.sin(turn)) - 14,
    Math.round(y - 76 * Math.cos(turn)) - 11, 28, 22)
}

function mapOptions(p: ScenePainter, detail: boolean) {
  const { left, top, side, centerX, groupX, groupY, checkX, checkY } = radarView
  p.cut('RadarMap.RadarMap_df_OptionBg', left, top, side, side)
  p.cut(radarKey + 'Highlight', left, top, 180, 180)
  p.cut(radarKey + 'GroupBox', groupX, groupY, 131, 81)
  p.label(tr('Настройки радара', 'Radar options'), centerX, 51, gold, 'center')
  const entries = [
    ['icn_party', tr('Группа', 'Party members')], ['icn_monster', tr('Монстры', 'Monsters')],
    ['player', tr('Моя позиция', 'My position')], ['fix', tr('Фиксация', 'Fixed view')],
  ] as const
  for (const [i, [key, name]] of entries.entries()) {
    const y = checkY + i * 17
    const active = p.hit('action', checkX, y, 100, 12, key)
    const on = optionChecked(p, key, detail)
    p.cut('Control.CheckBox' + (on ? '_checked' : ''), checkX, y, 12, 12, 'targets')
    p.label(name, checkX + 16, y + 10, active ? gold : on ? white : grey)
  }
}

function mapWindow(p: ScenePainter, x: number, y: number, back: boolean, detail = true) {
  const { left, top, width, height } = radarView
  p.layer(back ? 'radar-config' : 'radar', x, y, width, height + 12, () => {
    p.hit('move', left, top, 180, 180)
    const settings = p.count('options') % 2 ? !back : back
    p.cut(radarKey + 'Bg', left, top, 180, 146, 'vitality')
    if (settings) mapOptions(p, detail)
    else {
      mapFace(p, detail)
      const combat = p.count('zone') % 2 !== 0
      p.label(combat ? tr('Боевая Зона', 'Combat Zone') : tr('Мирная Зона', 'Peace Zone'),
        radarView.centerX, 189, combat ? '#f59982' : white, 'center')
      p.hit('action', left, 175, 180, 21, 'zone')
    }
    for (const button of radarButtons) {
      const { id, x: u, y: v, width: w, height: h, rimX, rimY, size } = button
      if (!detail && (id === 'recommend' || id === 'stream')) continue
      const active = id === 'options' ? p.hit('action', u, v, w, h, id) :
        id === 'plus' || id === 'minus' ? p.hit(id === 'plus' ? 'zoomIn' : 'zoomOut', u, v, w, h) : p.over(u, v, w, h)
      if (id === 'recommend' || id === 'stream') face(p, active, id, u, v)
      else {
        const name = id === 'plus' ? 'Plus' : id === 'minus' ? 'Minus' : 'Option'
        const state = active ? p.options.pressed ? '_Down' : '_Over' : ''
        p.cut(radarKey + name + 'Btn' + state, u, v, w, h)
      }
      // The socket rim covers the edge of the face, not the reverse.
      p.cut(radarKey + (id === 'options' ? 'Optionbtn_Ring' : 'PlusMinusBtn_Ring'), rimX, rimY, size, size)
      if (active) {
        const title = {
          options: settings ? tr('Карта', 'Map') : tr('Настройки радара', 'Radar options'),
          minus: tr('Отдалить', 'Zoom out'), plus: tr('Приблизить', 'Zoom in'),
          recommend: tr('Рек. бонусы', 'Recommendation bonus'), stream: tr('Трансляции', 'Streams'),
        }[id]
        p.tooltip((a, b) => p.label(title, a + 8, b + 17, gold), Math.ceil(p.ctx.measureText(title).width) + 22, 27)
      }
    }
  })
}

export function radar(p: ScenePainter, x: number, y: number, detail = false) {
  mapWindow(p, x, y, false, detail)
}

// RadarMapBackWnd is the reverse of the circular radar, not a separate
// rectangular options dialog. Show both sides in the dedicated comparison.
export function radarSettings(p: ScenePainter) {
  mapWindow(p, 465, 183, true)
}

type Entry = Icon | keyof typeof hud.items
function isHudItem(key: Entry): key is keyof typeof hud.items {
  return Object.hasOwn(hud.items, key)
}
const pages: readonly (readonly (Entry | null)[])[] = [
  ['1539', 'fire', 'flame', 'fury', null, null, null, null, null, null, null, 'target'],
  ['1401', '1402', '1013', '1016', '1218', null, '1028'],
  ['light', '1018', '1395', '1177', '1201', null, null, null, 'staff', 'staff', null, 'shot'],
  ['1392', '1035', null, '1398', '1395', '1430', '1255', null, null, null, null, 'portal'],
  [null, null, null, null, null, null, null, null, null, null, null, 's0343'],
  ['transform', 's1230', null, null, null, 'assist', 'follow', null, null, 'spirit', 'lock', 'pet'],
]

const initialPage = (row: number) => row === 4 ? 6 : row + 1
export function hasShortcut(row: number, index: number) {
  return !!pages[initialPage(row) - 1]?.[index]
}

export function skillCell(p: ScenePainter, x: number, y: number, visual: SlotVisual) {
  p.ctx.drawImage(visual.icon, x + 1, y + 1)
  if (visual.overlay) p.ctx.drawImage(visual.overlay, x + 1, y + 1)
  const active = p.over(x, y, 34, 34)
  p.cut('ItemWindow.ItemWindow_DF_Frame' + (active ? p.options.pressed ? '_Down' : '_Over' : ''), x, y, 34, 34)
}

export function shortcut(p: ScenePainter, x: number, y: number, page: number, index: number, first: boolean, row?: number) {
  const skill = pages[page - 1]?.[index]
  const sampleSlot = row === 0 && page === 1 ? p.options.panel?.skills[index] : undefined
  // The slot background exists even when the skill control is empty.
  p.cut('ItemWindow.SlotBox_Default', x, y, 34, 34, 'vitality')
  if (skill || sampleSlot) {
    const art = sampleSlot?.icon ?? (skill && (isHudItem(skill) ? sample(skill) : icon(skill)))
    if (!art) return
    const overlay = p.options.panel && row !== undefined ? p.options.panel.cooldownAt(row, index) :
      skill === 's1230' ? p.get('@cooldown') : undefined
    skillCell(p, x, y, sampleSlot ?? { icon: art, overlay })
    const active = p.over(x, y, 34, 34)
    if (!sampleSlot && (skill === 'shot' || skill === 'staff')) p.label(skill === 'shot' ? '99+' : '+6', x + 32, y + 31, white, 'right', 10)
    const key = first ? 'F' + (index + 1) : row === 1 || row === 2 ?
      (row === 2 ? 'K' : '') + '1234567890-*'[index] : ''
    if (key) p.label(key, x + 1, y + 8, '#fff0bd', 'left', 9)
    const detailed = p.count('details') % 2 === 0
    if (active) p.tooltip((left, top) => {
      p.label(tr('Быстрая клавиша', 'Shortcut') + (key ? ' · ' + key : ''), left + 9, top + 16, gold)
      if (!detailed) return
      p.ctx.drawImage(art, left + 9, top + 24)
      p.label(tr('Панель', 'Bar') + ' ' + page, left + 49, top + 38)
      p.label(tr('Ячейка', 'Slot') + ' ' + (index + 1), left + 49, top + 52, grey)
    }, 155, detailed ? 65 : 27)
  }
}

export function shortcutButton(p: ScenePainter, name: 'Up' | 'Down' | 'Left' | 'Right' | 'Rotate' |
    'ToolTipMin' | 'ToolTipMax' | 'Lock' | 'UnLock', x: number, y: number, key?: string) {
  const size = key?.startsWith('page') ? 14 : 15
  const active = p.hit(name === 'Rotate' ? 'rotate' : 'action', x, y, size, size, key)
  const suffix = active ? p.options.pressed ? '_down' : '_over' : ''
  p.cut('ShortcutWnd.' + (name === 'UnLock' && suffix ? 'Unlock' : name) + suffix, x, y, size, size, 'vitality')
}

function shortcutRow(p: ScenePainter, layout: ReturnType<typeof shortcutLayout>, row: number) {
  const { vertical } = p.options
  const edge = layout.at(row)
  const x = vertical ? edge : 0, y = vertical ? 0 : edge
  const df = 'ShortcutWnd.ShortcutWnd_DF_'
  if (vertical) {
    // The +1 height of the vertical BackTexture is relative to the parent.
    // The part starting at y=15 is clipped at the end of the last control.
    p.box('Windows.Windows_DF_Small_Bg', x - 2, 15, 42, 480)
    p.box(df + 'NumberGroupBox', x, 15, 38, 17)
  } else {
    p.box('Windows.Windows_DF_Small_Vertical_Bg', 15, y - 2, 480, 42)
    p.box(df + 'NumberGroupBox', 15, y, 17, 38)
  }
  rail(p, x, y, 38, vertical)
  // There is one extra group behind the four middle slots only, not a row
  // tiled with three groups. Preserve it in the stock/installed preview.
  p.cut(df + 'SlotGroupBox' + (vertical ? 'V' : ''), ...layout.group(row), 'vitality')
  const next = 'page+' + row, prev = 'page-' + row
  const initial = initialPage(row)
  const page = ((initial - 1 + p.count(next) - p.count(prev)) % 10 + 10) % 10 + 1
  if (vertical) {
    shortcutButton(p, 'Left', x + 1, 16, prev)
    shortcutButton(p, 'Right', x + 23, 16, next)
    p.label(String(page), x + 19, 28, white, 'center')
  } else {
    shortcutButton(p, 'Up', 16, y + 1, next)
    shortcutButton(p, 'Down', 16, y + 23, prev)
    p.label(String(page), 23, y + 24, white, 'center')
  }
  for (let col = 0; col < 12; col++) shortcut(p, ...layout.slot(row, col), page, col, row === 0, row)
  if (row === 0) {
    const resize = layout.rows === 5 ? 'min' : 'max'
    const extra = layout.rows === 1 ? 'max' : 'min'
    const lock = p.count('lock') % 2 ? 'Lock' : 'UnLock'
    if (vertical) {
      face(p, p.hit('action', x + 2, 1, 16, 14, resize), resize === 'max' ? 'expandV' : 'minimizeV', x + 2, 1)
      face(p, p.hit('action', x + 2, 477, 14, 14, extra), extra === 'max' ? 'expandH' : 'minimizeH', x + 2, 477)
      shortcutButton(p, lock, x + 23, 477, 'lock')
    } else {
      face(p, p.hit('action', 1, y + 2, 14, 14, resize), resize === 'min' ? 'expandH' : 'minimizeH', 1, y + 2)
      face(p, p.hit('action', 478, y + 2, 16, 14, extra), extra === 'min' ? 'expandV' : 'minimizeV', 478, y + 2)
      shortcutButton(p, lock, 478, y + 22, 'lock')
    }
  } else if (row === 1) {
    const hint = p.count('details') % 2 ? 'ToolTipMin' : 'ToolTipMax'
    shortcutButton(p, hint, x + (vertical ? 1 : 477), y + (vertical ? 476 : 1), 'details')
    shortcutButton(p, 'Rotate', x + (vertical ? 21 : 478), y + (vertical ? 478 : 22))
  }
}

const shot = 'AutoShotItemWnd.'
export function chargeCell(p: ScenePainter, x: number, y: number, visual: SlotVisual, count = p.options.panel?.counter) {
  p.ctx.save()
  p.ctx.imageSmoothingEnabled = true
  p.ctx.drawImage(visual.icon, x + 1, y + 1, 26, 26)
  p.ctx.restore()
  p.cut(shot + 'AutoShot_Panel', x, y, 28, 28, 'vitality')
  // The slot reads a 26px crop of the 32px BC2 allocation, not a rescale.
  if (visual.overlay) p.ctx.drawImage(visual.overlay, 0, 0, 26, 26, x + 1, y + 1, 26, 26)
  count?.(p.ctx, x + 1, y + 1)
}

function autoShots(p: ScenePainter, layout: ReturnType<typeof autoShotLayout>, selected: number) {
  const bursts: { image: HTMLCanvasElement; x: number; y: number }[] = []
  for (const { pet, header, slots } of layout.groups) {
    const [hx, hy] = header
    const first = pet ? 3 : 1
    const open = selected === first || selected === first + 1
    const hover = p.hit('action', hx, hy, 16, 16, 'charge' + (open ? 0 : first))
    p.cut(shot + (pet ? 'header_pet' : 'header_weapon'), hx, hy, 16, 16, 'vitality')
    if (hover && !open) {
      const title = pet ? tr('Заряды питомца', 'Pet shots') : tr('Заряды оружия', 'Weapon shots')
      p.tooltip((left, top) => p.label(title, left + 9, top + 17, gold), 124, 27)
    }
    for (const [i, [x, y]] of slots.entries()) {
      const id = first + i
      p.hit('action', x, y, 29, 29, 'charge' + (selected === id ? 0 : id))
      const bg = 'shotbg_' + (pet ? 'Pet' : 'Weapon') + (i ? 'Magic' : 'Warrior')
      p.cut(shot + bg, x, y, 29, 29, 'vitality')
      const sampleSlot = p.options.panel?.shots[id - 1]
      if (sampleSlot) {
        chargeCell(p, x, y, sampleSlot)
        if (sampleSlot.burst) bursts.push({ image: sampleSlot.burst, x, y })
        continue
      }
      if (pet || !i) continue
      p.ctx.drawImage(icon('shot'), x + 1, y + 1, 26, 26)
      p.cut(shot + 'AutoShot_Panel', x, y, 28, 28, 'vitality')
      p.label('99+', x + 25, y + 24, gold, 'right', 10)
    }
  }
  for (const {image, x, y} of bursts) p.ctx.drawImage(image, x - 18, y - 18)
  if (!layout.picker) return
  const { x, y } = layout.picker
  // The slot sheet and the window background have separate native crops.
  p.box('Windows.Windows_DF_Drawer_Bg', x, y, 102, 88)
  p.cut('ItemWindow.ItemWindow_DF_SlotBox', x + 7, y + 8, 73, 71)
  if (p.options.vertical) p.cut(shot + 'SubWndArrow_H', x + 98, y + 9, 8, 10, 'vitality')
  else p.cut(shot + 'SubWndArrow_W', x + 70, y + 84, 10, 8, 'vitality')
  p.hit('action', x, y, 102, 88, 'charge0')
  if (selected === 2) p.slot(x + 7, y + 7, 'shot', '99+')
}

export function paintShortcuts(p: ScenePainter, layout: ReturnType<typeof shortcutLayout>,
    shots: ReturnType<typeof autoShotLayout>, selected = 0) {
  for (let row = layout.rows - 1; row >= 0; row--) shortcutRow(p, layout, row)
  autoShots(p, shots, selected)
}

export function shortcutsLayer(p: ScenePainter, overview = false) {
  const { vertical } = p.options
  const layout = shortcutLayout(vertical, p.options.rows)
  const { width, height } = layout
  const [x, y] = overview ? [Math.floor((desktop.width - width) / 2), desktop.height - height] as const :
    layout.anchor(p.ctx.canvas.width, p.ctx.canvas.height)
  const selected = p.chosen('charge', overview ? 3 : 5, 0, 'shortcuts')
  const shots = autoShotLayout(vertical, !overview, selected)
  const children = shots.groups.map(g => g.bounds)
  if (shots.picker) children.push(shots.picker)
  p.layer('shortcuts', x, y, width, height, () => {
    if (p.count('lock') % 2 === 0) p.hit('move', 0, 0, width, height)
    paintShortcuts(p, layout, shots, selected)
  }, children)
}
