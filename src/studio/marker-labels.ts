import type { MarkerPart, MarkerPreset, MarkerSlider } from '../marker/settings.ts'
import { tr } from './i18n.ts'

export const markerName = (preset: MarkerPreset) => ({
  standard: tr('Стандартно', 'Default'), orbit: tr('Орбита', 'Orbit'),
  compass: tr('Компас', 'Compass'), lunar: tr('Полумесяц', 'Crescent'),
  lotus: tr('Лотос', 'Lotus'), rune: tr('Руны', 'Runes'),
  pulse: tr('Прицел', 'Reticle'), eclipse: tr('Затмение', 'Eclipse'),
  frost: tr('Иней', 'Frost'), flame: tr('Пламя', 'Flame'),
  laurel: tr('Лавр', 'Laurel'), vortex: tr('Вихрь', 'Vortex'),
  blades: tr('Клинки', 'Blades'), moth: tr('Мотылёк', 'Moth'),
  beacon: tr('Маяк', 'Beacon'), seraph: tr('Серафим', 'Seraph'),
})[preset]
export const partName = (part: MarkerPart) => ({
  ring: tr('Кольцо', 'Ring'), arrows: tr('Стрелки', 'Arrows'),
  glow: tr('Волна', 'Wave'), flash: tr('Центр', 'Core'),
})[part]
export const sliderName = (key: MarkerSlider) => ({
  brightness: tr('Яркость', 'Brightness'), size: tr('Размер рисунка', 'Artwork size'),
  glow: tr('Яркость волны', 'Wave brightness'), flash: tr('Яркость центра', 'Core brightness'),
})[key]
