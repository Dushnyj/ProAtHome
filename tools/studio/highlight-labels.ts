import {
  presetsFor, styleDefault, studioTracks, type HighlightSettings, type Preset, type StudioTrack,
} from '../../src/highlight/settings.ts'
import { tr } from './i18n.ts'
import { chargeNames } from '../highlight/charge-names.ts'
import { skillNames } from '../highlight/skill-names.ts'

export const trackName = (track: StudioTrack) => ({
  silver: tr('Активные умения', 'Active skills'),
  shot: tr('Автозаряды', 'Auto-shots'),
  flash: tr('Активация заряда', 'Shot activation'),
})[track]

const skillLabels: Partial<Record<Preset, readonly [string, string]>> = skillNames
export function presetName(key: Preset, track: StudioTrack) {
  if (key === 'standard') return tr('Стандартно', 'Default')
  if (key === 'off') return track === 'flash' ? tr('Без эффекта', 'No effect') : tr('Без подсветки', 'No highlight')
  const label = (track === 'silver' && skillLabels[key]) || chargeNames[key]
  return tr(label[0], label[1])
}

const labels = {
  color: ['Основной цвет', 'Main color'], accent: ['Цвет блика', 'Highlight color'],
  keyline: ['Цвет окантовки', 'Outline color'], thickness: ['Толщина', 'Width'],
  opacity: ['Непрозрачность', 'Opacity'], shade: ['Затемнение', 'Dimming'],
  inset: ['Отступ', 'Inset'], length: ['Длина уголков', 'Corner length'],
  reverse: ['Обратное направление', 'Reverse direction'], inward: ['Обратное движение', 'Reverse motion'],
  minimum: ['Минимальная яркость', 'Minimum brightness'], strength: ['Интенсивность', 'Intensity'],
  trail: ['Длина следа', 'Trail length'], width: ['Ширина блика', 'Glint width'], size: ['Размер', 'Size'],
} as const
export type Param = keyof typeof labels
export const paramName = (k: Param) => tr(labels[k][0], labels[k][1])
export const units = (k: Param) => ['thickness', 'inset', 'length', 'width'].includes(k) ? ' px' : '%'
export const unchanged = () => tr('Не изменять', 'Keep original')
const enabled = (b: boolean) => b ? tr('Вкл.', 'On') : tr('Выкл.', 'Off')
function format(k: Param, v: unknown) {
  if (typeof v === 'number') return v + units(k)
  if (typeof v === 'boolean') return enabled(v)
  return typeof v === 'string' ? v : enabled(false)
}

export function highlightChanges(a: HighlightSettings, b: HighlightSettings) {
  const rows: string[][] = []
  for (const track of studioTracks) {
    const x = a[track], y = b[track], title = trackName(track)
    if (x.enabled !== y.enabled) rows.push([title, enabled(x.enabled), enabled(y.enabled)])
    if (x.preset !== y.preset) rows.push([title + tr(' · Вид', ' · Style'),
      presetName(x.preset, track), presetName(y.preset, track)])
    for (const key of presetsFor(track)) {
      if (key === 'standard' || key === 'off' || (!x.styles[key] && !y.styles[key])) continue
      const defaults = styleDefault(track, key)
      const first = x.styles[key] ?? defaults, second = y.styles[key] ?? defaults
      for (const field of Object.keys(labels) as Param[]) {
        const l = Reflect.get(first, field), r = Reflect.get(second, field)
        if (l !== r) rows.push([title + ' · ' + presetName(key, track) + ' · ' + paramName(field),
          format(field, l), format(field, r)])
      }
    }
  }
  return rows
}
