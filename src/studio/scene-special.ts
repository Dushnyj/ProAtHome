import { cyan, gold, grey, icon, slice, white, type Icon, type ScenePainter as Painter } from './scene-draw.ts'
import { state } from './scene-controls.ts'
import { tr } from './i18n.ts'

// Window, template and row dimensions from the original client layout.
// Scores, item choices and point allocations are local examples.
export const specialLayout = {
  AbilityUIWnd: [34279, 957, 693],
  AbilityCategory: [20177, 305, 505],
  AbilitySlot: [31140, 87, 105],
  ChoicesWnd: [231714, 711, 263],
  ChoicesSlot: [228576, 110, 136],
  LeaderboardWnd: [581357, 245, 367],
  LeaderboardSubWnd: [580467, 245, 367],
} as const

const prizes: readonly Icon[] = ['gold', 'enchant', 'scroll', 'emerald', 'ruby', 'crystal']
const skills: readonly Icon[] = ['s1086', 's1230', 's1040', 's1068', 's1085', 's1077',
  's1359', 's1342', 's1036', 's1087', 's1059', 's1395', 's0045', 's0121', 's1235', 's0280']

function choices(p: Painter) {
  const x = 8, y = 10
  p.pane(727, 280, tr('Выбор награды', 'Choose a reward'), true, false, 'opaque')
  const over = p.hit('close', x + 689, y + 8, 15, 15)
  p.cut('FRAMECTRL.' + (over ? p.options.pressed ? 'FrameCloseOnBtn' : 'frameclosebtn_over' : 'FrameCloseBtn'),
    x + 689, y + 8, 15, 15, 'chat')
  const selected = p.chosen('prize', prizes.length)
  const taken = p.count('receive') > 0
  p.box('GroupBox.GroupBox_DF_Pattern', x + 7, y + 35, 697, 38, 'vitality')
  p.label(taken ? tr('Награда получена', 'Reward claimed') : tr('Выберите один предмет', 'Select one item'),
    x + 355, y + 58, gold, 'center', 12, true)
  p.box('GroupBox.GroupBox_DF_Frame', x + 6, y + 79, 699, 150, 'vitality')
  const captions = [tr('Золото', 'Gold'), tr('Заточка', 'Enchant'), tr('Свиток', 'Scroll'),
    tr('Изумруд', 'Emerald'), tr('Рубин', 'Ruby'), tr('Кристалл', 'Crystal')]
  for (const [i, name] of prizes.entries()) {
    const left = x + 13 + 115 * i, top = y + 86
    const hot = !taken && p.hit('action', left, top, 110, 136, 'prize' + i)
    p.cut('ChoicesWnd.ChoicesSlotBg', left, top, 110, 136, 'vitality')
    if (hot || i === selected) p.cut('ChoicesWnd.ChoicesSlotBtn', left, top, 110, 136, 'vitality')
    p.ctx.drawImage(icon(name), left + 35, top + 22, 40, 40)
    p.cut('ChoicesWnd.ChoicesIconFrame', left + 29, top + 16, 54, 55, 'vitality')
    p.box('AbilityWnd.AbilityIBgLine', left + 34, top + 21, 42, 42, 'vitality')
    p.label(captions[i]!, left + 55, top + 99, selected === i ? gold : white, 'center')
    p.label('× ' + [100, 5, 10, 1, 1, 50][i], left + 55, top + 117, grey, 'center')
  }
  p.button(taken ? tr('Получено', 'Claimed') : tr('Получить', 'Claim'), x + 298, y + 231, 115,
    'receive', taken ? 'disable' : undefined, true)
}

function rankings(p: Painter) {
  const mini = p.count('minimize') % 2 !== 0
  if (mini) {
    const s = state(p, 0, 0, 32, 32, 'minimize')
    p.put('LeaderboardWnd.Icon_DF_Min_Leaderboard' + ['', '_over', '_down'][s], 0, 0, 'vitality')
    return
  }
  const locked = p.count('lock') % 2
  if (!locked) p.hit('move', 0, 0, 245, 23)
  p.box('Windows.Windows_DF_Leaderboard_Bg', 0, 0, 245, 367, 'vitality')
  p.label(tr('Рейтинг', 'Ranking'), 11, 16, gold, 'left', 12, true)
  const s = state(p, 199, 7, 15, 15, 'lock')
  p.put('ShortcutWnd.' + (locked ? 'Lock' : s ? 'Unlock' : 'UnLock') + ['', '_over', '_down'][s], 199, 7, 'vitality')
  const compact = state(p, 222, 6, 15, 15, 'minimize')
  p.cut('FRAMECTRL.' + ['FrameMiniBtn', 'frameminibtn_over', 'FrameMiniOnBtn'][compact], 222, 6, 15, 15, 'chat')
  const colors = ['Yellow', 'White', 'Orange', 'Red', 'Pink', 'Purple', 'Blue', 'Cyan', 'Green', 'Gray']
  const names = ['MoonCat', 'Astra', 'Sirius', 'Nova', 'Selene', 'Kai', 'Noctis', 'Geo', 'Luna', 'Flint']
  for (const [i, name] of names.entries()) {
    const y = 23 + 34 * i
    p.box('LeaderboardWnd.Leaderboard_Row_Bg_' + colors[i], 23, y + 1, 213, 31, 'vitality')
    if (p.hit('action', 8, y, 228, 32, 'row' + i) || p.chosen('row', 10, -1) === i)
      p.box('ListCtrl.ListCtrl_DF_Highlight', 23, y + 1, 213, 31)
    p.ctx.drawImage(icon(skills[i]!), 8, y)
    p.label(String(i + 1), 55, y + 21, gold, 'center')
    p.label(name, 72, y + 21)
    p.box('Divider.Divider_DF', 183, y + 7, 2, 17)
    p.label(String(3650 - i * 139), 229, y + 21, white, 'right')
  }
}

export function special(p: Painter) {
  p.layer('choices', -44, 135, 727, 280, () => choices(p))
  const mini = (p.options.actions?.get('ranks:minimize') ?? 0) % 2 !== 0
  p.layer('ranks', 699, 92, mini ? 32 : 245, mini ? 32 : 367, () => rankings(p))
}

function abilityButton(p: Painter, name: string, label: string, x: number, id: string) {
  const s = state(p, x, 660, 107, 36, id)
  const img = p.get('AbilityWnd.Ability' + name + 'Btn' + ['', '_over', '_down'][s], 'vitality')!
  // The actual face is 32×36 in a 32×64 atlas. Its middle columns tile.
  slice(p.ctx, img, [14, 17, 32, 36, 36, 36], x, 660, 107, 36)
  p.label(label, x + 53, 682 + Number(s === 2), white, 'center')
}

export function abilities(p: Painter) {
  const [, w, h] = specialLayout.AbilityUIWnd
  p.layer('abilities', -37, -80, w + 16, h + 17, () => {
    p.pane(w + 16, h + 17, tr('Способности', 'Abilities'), false)
    const tab = p.chosen('preset', 3)
    const section = 'AbilityWnd.'
    p.inset(8, 55, 956, 594, '4th')
    p.box(section + 'HeaderLongBg', 10, 57, 952, 32, 'vitality')
    for (let i = 0; i < 3; i++) {
      const mode = state(p, 13 + i * 46, 61, 44, 24, 'preset' + i)
      const suffix = mode === 2 ? '_down' : tab === i ? '_selected' : mode ? '_over' : ''
      p.put('SubTab.SubTabButton_' + 'ABC'[i] + suffix, 18 + i * 46, 61, 'tabs')
    }
    const names = [tr('Атака', 'Offense'), tr('Защита', 'Defense'), tr('Поддержка', 'Support')]
    let total = 0
    const reset = p.count('reset' + tab)
    const selected = p.chosen('ability-' + tab + '-' + reset + '-', 72, 0)
    for (let c = 0; c < 3; c++) {
      const left = 12 + c * 317
      const group = names[c]!
      p.cut(section + 'AbilityBg0' + (c + 1), left, 93, 314, 557, 'vitality')
      const [iw, ih] = [[20, 23], [19, 24], [25, 29]][c] as [number, number]
      p.cut(section + 'AbilityIcon0' + (c + 1), left + 94, 103, iw, ih, 'vitality')
      p.label(group, left + 164, 119, gold, 'center', 13, true)
      let spent = 0
      // The four columns and six rows of AbilitySlot00…53 inherit
      // the template size. XDAT records specify a 72×80 anchor pitch.
      for (let row = 0; row < 6; row++) for (let col = 0; col < 4; col++) {
        const n = row * 4 + col
        if ((col + 2 * row + c + tab) % 5 === 2) continue
        const idx = c * 24 + n
        const x = left + 5 + col * 72, y = 134 + row * 80
        const id = 'ability-' + tab + '-' + reset + '-' + idx
        const cost = reset ? 0 : row < 3 ? (col + c + tab) % 4 : 0
        const level = (cost + p.count(id)) % 4
        const hot = p.hit('action', x + 24, y + 42, 40, 40, id)
        spent += level
        const picture = skills[(idx + tab * 5) % skills.length]!
        p.ctx.drawImage(icon(picture), x + 24, y + 42, 40, 40)
        if (!level) p.box(section + 'AbilityItemDisable', x + 24, y + 42, 40, 40, 'vitality')
        p.cut('ChoicesWnd.ChoicesIconFrame', x + 18, y + 36, 54, 55, 'vitality')
        p.box(section + 'AbilityIBgLine', x + 23, y + 41, 42, 42, 'vitality')
        if (hot || selected === idx) p.box(section + (hot && !p.options.pressed ? 'AbilitySlotOver' : 'AbilitySlotDown'),
          x + 24, y + 42, 40, 40, 'vitality')
        p.box(section + 'AbilityTextBg', x + 48, y + 72, 34, 19, 'vitality')
        p.label(level + '/3', x + 65, y + 86, level ? cyan : grey, 'center', 10)
        if (hot) p.tooltip((u, v) => {
          p.ctx.drawImage(icon(picture), u + 8, v + 8)
          p.label(group + ' · ' + (n + 1), u + 47, v + 21, gold)
          p.label(tr('Уровень ', 'Level ') + level + '/3', u + 47, v + 37)
        }, 156, 48)
      }
      p.label(tr('Вложено: ', 'Spent: ') + spent, left + 157, 145, grey, 'center')
      total += spent
    }
    p.label(tr('Очки способностей: ', 'Ability points: ') + total, 159, 78, white)
    p.label([tr('Воин', 'Fighter'), tr('Маг', 'Mystic'), tr('Целитель', 'Healer')][tab]!, 486, 78, gold, 'center', 13, true)
    p.inset(8, 654, 956, 49, '4th')
    p.button(tr('Сбросить', 'Reset'), 12, 663, 147, 'reset' + tab)
    abilityButton(p, 'Green', tr('Применить', 'Apply'), 740, 'preview')
    abilityButton(p, 'Red', tr('Отмена', 'Cancel'), 851, 'cancel')
    p.hit('close', 851, 660, 107, 36)
    if (p.count('preview')) p.label(tr('Предпросмотр', 'Preview'), 481, 682, grey, 'center')
  })
}
