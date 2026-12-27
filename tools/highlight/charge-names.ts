import type { Design } from '../../src/highlight/settings.ts'

export const chargeNames = {
  outline: ['Тонкий кант', 'Fine edge'], corners: ['Уголки', 'Corners'],
  bevel: ['Бронза', 'Bronze'], shade: ['Завеса', 'Canopy'],
  underline: ['Нижняя грань', 'Lower edge'], pulse: ['Пульс', 'Pulse'],
  flow: ['Перелив', 'Shimmer'], comet: ['Комета', 'Comet'],
  glint: ['Блик', 'Glint'], reflection: ['Боковые грани', 'Side rails'],
  flash: ['Вспышка', 'Flash'], rim: ['Оправа', 'Rim'], ring: ['Кольцо', 'Ring'],
  sparks: ['Искры', 'Sparks'], veil: ['Дымка', 'Mist'],
} as const satisfies Record<Design, readonly [string, string]>
