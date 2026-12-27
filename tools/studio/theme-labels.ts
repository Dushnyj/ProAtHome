import { tr } from './i18n.ts'
import {
  colorKeys, opacityKeys, themeGroups, themePresets,
  type ColorKey, type OpacityKey, type ThemeGroup, type ThemePreset, type ThemeSettings,
} from '../../src/theme/settings.ts'

export const presetName = (key: ThemePreset) => ({
  standard: tr('Стандартно', 'Default'), moon: tr('Лунный кот', 'Mooncat'),
  graphite: tr('Графит', 'Graphite'), obsidian: tr('Обсидиан', 'Obsidian'),
  arcana: tr('Аркана', 'Arcana'), bastion: tr('Бастион', 'Bastion'), elysium: tr('Элизиум', 'Elysium'),
})[key]
export const colorName = (key: ColorKey) => ({
  panel: tr('Фон', 'Background'), trim: tr('Рамка', 'Border'), accent: tr('Акцент', 'Accent'),
  decor: tr('Декор', 'Decoration'), button: tr('Кнопки', 'Buttons'), slot: tr('Ячейки', 'Slots'),
})[key]
export const groupName = (g: ThemeGroup) => ({
  community: tr('Сообщество (Alt+B)', 'Community (Alt+B)'), services: tr('Сервисы', 'Services'),
  achievements: tr('Достижения', 'Achievements'), exchange: tr('Биржа', 'Exchange'),
  olympiad: tr('Олимпиада', 'Olympiad'), special: tr('Другие окна', 'Other windows'),
  windows: tr('Окна', 'Windows'), controls: tr('Кнопки и вкладки', 'Controls'),
  hud: tr('Персонаж и группа', 'Character and party'), shortcuts: tr('Панели умений', 'Shortcuts'),
  inventory: tr('Инвентарь', 'Inventory'), radar: tr('Радар', 'Radar'),
})[g]
export const opacityName = (key: OpacityKey) => ({
  panel: tr('Окна', 'Windows'), chat: tr('Чат', 'Chat'), radar: tr('Стекло радара', 'Radar glass'),
  hud: tr('Персонаж и группа', 'Character & party'), tracks: tr('Фон полосок', 'Bar tracks'),
  shortcuts: tr('Панели умений', 'Shortcut bars'), cells: tr('Ячейки панели', 'Shortcut slots'),
  slot: tr('Ячейки сумки', 'Inventory slots'), tips: tr('Подсказки', 'Tooltips'),
})[key]
export function themeChanges(a: ThemeSettings, b: ThemeSettings) {
  const rows: string[][] = []
  if (a.preset !== b.preset) rows.push([tr('Тема', 'Theme'), presetName(a.preset), presetName(b.preset)])
  const state = (on: boolean) => on ? tr('Вкл.', 'On') : tr('Выкл.', 'Off')
  for (const g of themeGroups) if (a.groups[g] !== b.groups[g]) {
    rows.push([tr('Тема · ', 'Theme · ') + groupName(g), state(a.groups[g]), state(b.groups[g])])
  }
  for (const p of themePresets) {
    const x = a.styles[p], y = b.styles[p]
    const prefix = presetName(p) + ' · ', auto = tr('По умолчанию', 'Default')
    for (const k of colorKeys) if (x.colors[k] !== y.colors[k]) {
      rows.push([prefix + colorName(k), x.colors[k] ?? auto, y.colors[k] ?? auto])
    }
    for (const k of opacityKeys) if (x.opacity[k] !== y.opacity[k]) {
      rows.push([prefix + opacityName(k) + ' · %', x.opacity[k] + '%', y.opacity[k] + '%'])
    }
  }
  return rows
}
