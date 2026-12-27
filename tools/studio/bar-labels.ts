import { barDefaults, groups, stats, type Bar, type BarsSettings, type Group, type Stat } from '../../src/bars/settings.ts'
import { tr } from './i18n.ts'

export const groupName = (group: Group) => ({
  main: tr('Основные', 'Main bars'),
  party: tr('Группа', 'Party'),
  compact: tr('Группа · компактный вид', 'Party · compact'),
  pet: tr('Питомцы и саммоны группы', 'Party pets and summons'),
})[group]
export const statName = (stat: Stat | 'vitality') => stat === 'vitality' ? tr('Виталити', 'Vitality') :
  stat === 'exp' ? tr('Опыт', 'EXP') : stat.toUpperCase()
export const linkLabel = () => tr('Использовать основные цвета', 'Use main bar settings')
export const barLabel = (k: keyof Bar) => ({
  color: tr('Цвет', 'Color'),
  opacity: tr('Непрозрачность', 'Opacity'),
  brightness: tr('Яркость', 'Brightness'),
  flat: tr('Однотонная', 'Solid fill'),
})[k]

export function barChanges(a: BarsSettings, b: BarsSettings) {
  const rows: string[][] = []
  const label = (v: Bar[keyof Bar]) => {
    if (typeof v === 'boolean') return v ? tr('Вкл', 'On') : tr('Выкл', 'Off')
    if (typeof v === 'number') return v + '%'
    return v ?? tr('Стандартно', 'Default')
  }
  for (const key of Object.keys(barDefaults) as (keyof Bar)[]) {
    const first = a.vitality[key], second = b.vitality[key]
    if (first !== second) rows.push([statName('vitality') + ' · ' + barLabel(key), label(first), label(second)])
  }
  for (const group of groups) {
    if (group !== 'main' && a.linked[group] !== b.linked[group]) {
      rows.push([groupName(group) + ' · ' + linkLabel(), label(a.linked[group]), label(b.linked[group])])
    }
    const before: Partial<Record<Stat, Bar>> = a[group], after: Partial<Record<Stat, Bar>> = b[group]
    for (const stat of stats[group]) for (const key of Object.keys(barDefaults) as (keyof Bar)[]) {
      const first = before[stat]![key], second = after[stat]![key]
      if (first !== second) rows.push([groupName(group) + ' · ' + statName(stat) + ' · ' + barLabel(key), label(first), label(second)])
    }
  }
  return rows
}
