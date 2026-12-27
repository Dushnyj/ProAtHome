import { failure } from '../messages.ts'

// Values stored in user sets are independent of any installed UTX package.
const flag = (v: unknown) => typeof v === 'boolean' ? v : undefined
const color = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : undefined
const range = (min: number, max: number) => (v: unknown) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined
const choice = <T extends string>(...options: T[]) => (v: unknown) =>
  options.find(option => option === v)

// The original format is closed, including its set of styles. A new style missing
// all of its line controls must never be treated as an old set.
const legacyStyles = ['radial', 'outline', 'none'] as const
const legacyRules = {
  style: choice(...legacyStyles),
  direction: choice('clockwise', 'counterclockwise'),
  shadeColor: color,
  shadeOpacity: range(0, 100),
  fade: flag,
  outlineColor: color,
  thickness: range(1, 4),
  nearReady: flag,
  nearColor: color,
  numbers: choice('remaining', 'elapsed', 'none'),
  textColor: color,
  fontSize: range(7, 14),
  position: choice('center', 'top-left', 'top-right', 'bottom-left', 'bottom-right'),
  percent: flag,
  stroke: flag,
  strokeColor: color,
  shadow: flag,
  inset: range(0, 4),
  finish: choice('original', 'glow', 'flash', 'outline', 'none'),
  finishColor: color,
  intensity: range(0, 100),
}
const rules = {
  ...legacyRules,
  style: choice(...legacyStyles, 'horizon', 'shutter'),
  horizonDirection: choice('up', 'down', 'right', 'left'),
  shutterDirection: choice('horizontal', 'vertical', 'diagonal'),
  lineColor: color,
  lineWidth: range(1, 3),
  lineGlow: flag,
}
export type Settings = { [K in keyof typeof rules]: NonNullable<ReturnType<(typeof rules)[K]>> }

// Defaults for fields introduced in v2 also define the migration of every v1 snapshot.
const lineDefaults = {
  horizonDirection: 'up', shutterDirection: 'horizontal', lineColor: '#29EBFF', lineWidth: 1, lineGlow: true,
} as const

export const defaults: Settings = Object.freeze({
  style: 'radial', direction: 'clockwise', shadeColor: '#000000', shadeOpacity: 73, fade: false,
  outlineColor: '#29EBFF', thickness: 2, nearReady: true, nearColor: '#52FFB5',
  numbers: 'none', textColor: '#FFFFFF', fontSize: 7, position: 'bottom-right',
  percent: false, stroke: true, strokeColor: '#050910', shadow: false, inset: 3,
  finish: 'original', finishColor: '#52FFB5', intensity: 90,
  ...lineDefaults,
})

// Hidden contour and text settings do not affect a stock sector.
export function standardProgress(s: Settings) {
  return s.style === defaults.style && s.numbers === defaults.numbers &&
    s.direction === defaults.direction && s.shadeColor === defaults.shadeColor &&
    s.shadeOpacity === defaults.shadeOpacity && s.fade === defaults.fade
}

export function standardSettings(s: Settings) {
  return standardProgress(s) && s.finish === defaults.finish
}

const legacy = Object.entries(legacyRules)
const current = Object.entries(rules)
const invalidStructure = () => failure('Неверный состав настроек перезарядки.', 'Invalid cooldown settings structure.')

export function parseSettings(value: unknown): Settings {
  return readSettings(value, 'auto')
}

// Only a standalone settings object lacks an envelope. A declared version is binding:
// never downgrade a v2 preset to v1 because required fields have been lost.
export function readSettings(value: unknown, version: 1 | 2 | 'auto'): Settings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidStructure()
  const count = Reflect.ownKeys(value).length
  const old = version === 1 || (version === 'auto' && count === legacy.length)
  const entries = old ? legacy : current
  if (count !== entries.length) throw invalidStructure()
  const normalized: Record<string, string | number | boolean> = {}
  for (const [key, decode] of entries) {
    const field = Object.getOwnPropertyDescriptor(value, key)
    const result = field?.enumerable ? decode(field.value) : undefined
    if (result === undefined) throw failure(
      'Недопустимый параметр перезарядки: ' + key,
      'Invalid cooldown setting: ' + key)
    normalized[key] = result
  }
  return (old ? { ...normalized, ...lineDefaults } : normalized) as Settings
}

export const inset = (s: Settings) => Math.max(s.position === 'center' ? 0 : s.inset,
  s.style === 'outline' ? s.thickness : 0)
export const glyphWidth = (ch: string, size: number) => Math.round(size * (ch === '1' ? 3 : 5) / 7)
export const gap = (size: number) => Math.floor(size / 7)
export const textWidth = (label: string, size: number) =>
  [...label].reduce((n, ch) => n + glyphWidth(ch, size) + gap(size), -gap(size))

/** Reserve the widest possible label for the whole animation. Never resize individual frames. */
export function fittedSize(s: Settings): number {
  if (s.numbers === 'none') return s.fontSize
  const label = (s.numbers === 'remaining' ? '100' : '88') + (s.percent ? '%' : '')
  const width = 32 - 2 * (inset(s) + Number(s.stroke)) - Number(s.shadow)
  let size = s.fontSize
  while (size > 7 && textWidth(label, size) > width) size--
  return size
}
