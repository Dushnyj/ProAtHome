import type { Indicator, State, TargetSymbol } from '../../src/targets/settings.ts'
import { tr } from './i18n.ts'

export const targetName = (state: State) => ({
  normal: tr('Наведение', 'Hover'), target: tr('Выбранная цель', 'Selected target'), attack: tr('Можно атаковать', 'Attackable target'),
})[state]
export const targetLabel = (k: keyof Indicator) => ({
  symbol: tr('Иконка', 'Icon'), custom: tr('Изображение', 'Image'),
  visible: tr('Показывать', 'Show'), size: tr('Размер', 'Size'), color: tr('Цвет', 'Color'),
  opacity: tr('Непрозрачность', 'Opacity'), stroke: tr('Обводка', 'Stroke'),
  strokeColor: tr('Цвет обводки', 'Stroke color'),
})[k]

export const symbolName = (key: TargetSymbol) => ({
  unchanged: tr('Без изменений', 'Unchanged'),
  standard: tr('Стандартно', 'Default'),
  crystal: tr('Кристалл', 'Crystal'),
  chevrons: tr('Шевроны', 'Chevrons'),
  star: tr('Звезда', 'Star'),
  crescent: tr('Полумесяц', 'Crescent'),
  reticle: tr('Прицел', 'Reticle'),
  wing: tr('Крыло', 'Wing'),
  crown: tr('Корона', 'Crown'),
  flame: tr('Пламя', 'Flame'),
  shield: tr('Щит', 'Shield'),
  skull: tr('Череп', 'Skull'),
  custom: tr('Своя иконка', 'Custom icon'),
})[key]
