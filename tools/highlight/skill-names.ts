import type { PersistentDesign } from '../../src/highlight/persistent.ts'

export const skillNames = {
  outline: ['Тонкий кант', 'Fine edge'], corners: ['Уголки', 'Corners'],
  bevel: ['Сталь', 'Steel'], shade: ['Прилив', 'Tide'],
  underline: ['Нижняя грань', 'Lower edge'], pulse: ['Пульс', 'Pulse'],
  flow: ['Волна', 'Wave'], comet: ['Комета', 'Comet'],
  glint: ['Блик', 'Glint'], reflection: ['Отражение', 'Reflection'],
} as const satisfies Record<PersistentDesign, readonly [string, string]>
