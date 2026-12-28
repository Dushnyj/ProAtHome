import type { Style, MessageEvent } from '../system-messages/catalogue.ts'
import { allPresetNames, type MessagePreset } from '../system-messages/profiles.ts'
import type { Position } from '../system-messages/reference.ts'
import type { MessagePresets, MessageOverrides, EventSettings, GroupSettings } from '../system-messages/settings.ts'
import { tr } from './i18n.ts'

type Pair = readonly [string,string]
const presets: Record<MessagePreset,Pair> = {
  compact:['Кратко','Compact'], combat:['Бой','Combat'], hunt:['Охота','Hunting'],
  standard:['Стандартно','Default'], classic:['Классика','Classic'], moon:['Лунный кот','Moon Cat'],
  minimal:['Минимализм','Minimal'], pvp:['PvP','PvP'], olympiad:['Олимпиада','Olympiad'],
  pve:['PvE','PvE'], support:['Поддержка','Support'], quiet:['Тишина','Quiet'],
}
const names: Record<Style,Pair> = {
  battleState:['Цель и усиления','Target and power-ups'], siege:['Боевая зона и осада','Combat zone and siege'],
  matches:['Очередь на Олимпиаду','Olympiad queue'], items:['Расходники','Consumables'],
  target:['Цель и дистанция','Target and range'], conditions:['Ограничения','Restrictions'],
  resources:['Нехватка HP и MP','Low HP and MP'], interruption:['Прерывание','Interruption'],
  cooldown:['Перезарядка','Cooldown'], incoming:['Полученный урон','Damage taken'],
  defense:['Защита','Defense'], miss:['Промахи','Misses'], critical:['Критические удары','Critical hits'],
  barrier:['Барьеры','Barriers'], healing:['Восстановление','Healing'], effect:['Эффекты','Effects'],
  removed:['Снятие эффектов','Effects removed'], use:['Применение','Use'], supplies:['Заряды и стрелы','Shots and arrows'],
  loot:['Добыча','Loot'], experience:['Опыт и SP','Experience and SP'], progress:['Уровень','Level'],
  inventory:['Инвентарь','Inventory'], companion:['Питомцы и слуги','Pets and servitors'],
  death:['Гибель в PvP','PvP deaths'], kill:['Победы в PvP','PvP kills'], clan:['Клан','Clan'],
  olympiad:['Олимпиада','Olympiad'], pointsWon:['Получение очков','Points gained'],
  pointsLost:['Потеря очков','Points lost'], assist:['Цель группы','Party target'],
}
const anchors: Record<Position,Pair> = {
  1:['Сверху слева','Top left'], 2:['Сверху по центру','Top center'], 3:['Сверху справа','Top right'],
  4:['Слева','Middle left'], 5:['По центру','Center'], 6:['Справа','Middle right'],
  7:['Снизу по центру','Bottom center'], 8:['Снизу справа','Bottom right'],
}
export const positionName = (n:Position) => tr(...anchors[n])
export const presetName = (key:MessagePreset) => tr(...presets[key])
export const groupName = (key:Style) => tr(...names[key])
export const categoryName = (e:MessageEvent) => e.style ? groupName(e.style) :
  e.topic === 'spoil' ? 'Spoil' : tr('Результат умения','Skill outcome')

function describe(row: EventSettings | GroupSettings | undefined) {
  if (!row) return '—'
  const on = (value:boolean) => value ? tr('Вкл.','On') : tr('Выкл.','Off')
  const s = row.screen
  const screen = typeof s === 'object' ? [
    s.enabled !== undefined && tr('Экран: ','Screen: ') + on(s.enabled),
    s.position && positionName(s.position), s.duration && s.duration + tr(' с',' s'),
    s.speed !== undefined && tr('Скорость ', 'Speed ') + s.speed, s.text?.ru, s.text?.en,
  ].filter(Boolean).join(' · ') : s !== undefined && tr('Экран: ','Screen: ') + on(s)
  return [row.color, row.short !== undefined && tr('Кратко: ','Short: ') + on(row.short),
    ...('message' in row ? [row.message?.ru,row.message?.en] : []), screen].filter(Boolean).join(' · ') || '—'
}

export function messageDifferences(a:MessagePresets,b:MessagePresets) {
  const title = tr('Сообщения','Messages')
  const rows:string[][] = []
  if (a.preset !== b.preset) rows.push([title,presetName(a.preset),presetName(b.preset)])
  const fields = (s:MessageOverrides) => new Map([
    ...s.groups?.map(g => [groupName(g.group),describe(g)] as const) ?? [],
    ...s.events?.map(e => ['#' + e.id,describe(e)] as const) ?? [],
  ])
  for (const preset of allPresetNames) {
    const before = a.overrides?.[preset], after = b.overrides?.[preset]
    if (before === after) continue
    const left = fields(before ?? {}), right = fields(after ?? {})
    for (const key of new Set([...left.keys(), ...right.keys()])) {
      if (left.get(key) !== right.get(key)) rows.push([
        [title,presetName(preset),key].join(' · '),left.get(key) ?? '—',right.get(key) ?? '—',
      ])
    }
  }
  return rows
}
