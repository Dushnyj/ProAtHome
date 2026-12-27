import { failure } from '../messages.ts'

export const states = ['normal', 'target', 'attack'] as const
export type State = typeof states[number]
const v4Designs = ['crystal', 'chevrons', 'star', 'crescent', 'reticle'] as const
export const designs = [...v4Designs, 'wing', 'crown', 'flame', 'shield', 'skull'] as const
export const choices = ['standard', ...designs, 'custom'] as const
export const symbols = [...choices, 'unchanged'] as const
export type TargetSymbol = typeof symbols[number]

export type Indicator = {
  symbol: TargetSymbol
  custom: string | null // canonical Base64 of 32 × 32 RGBA; retained while a preset is selected
  visible: boolean
  color: string | null // null keeps the original multicolored ornament
  opacity: number
  size: number
  stroke: number
  strokeColor: string
}
export type TargetSettings = Record<State, Indicator>

const stock = (symbol: 'standard' | 'unchanged' = 'standard'): Indicator => Object.freeze({
  symbol, custom: null,
  visible: true, color: null, opacity: 100, size: 16, stroke: 0, strokeColor: '#090B18',
})
export const targetDefaults: TargetSettings = Object.freeze({ normal: stock(), target: stock(), attack: stock() })
export const untouchedTargets: TargetSettings = Object.freeze({
  normal: stock('unchanged'), target: stock('unchanged'), attack: stock('unchanged'),
})

function neutral(s: Indicator) {
  return s.visible && s.color === null && s.opacity === 100 && s.size === 16 && !s.stroke
}

export function standardIndicator(s: Indicator) {
  return s.symbol === 'standard' && neutral(s)
}

export function untouchedIndicator(s: Indicator) {
  return s.symbol === 'unchanged' && neutral(s)
}

export function standardTargets(s: TargetSettings) {
  return states.every(state => standardIndicator(s[state]))
}

function fields(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== keys.length ||
      keys.some(k => {
        const d = Object.getOwnPropertyDescriptor(value, k)
        return !d?.enumerable || !('value' in d)
      })) {
    throw failure('Неверный состав настроек индикаторов цели.', 'Invalid target indicator settings structure.')
  }
  return value as Record<string, unknown>
}

const symbolsByName = new Set<string>(symbols)
const v4Symbols = new Set<string>(['standard', ...v4Designs, 'custom', 'unchanged'])
function isSymbol(value: unknown, schema: TargetSchema): value is TargetSymbol {
  return typeof value === 'string' && (schema === 4 ? v4Symbols : symbolsByName).has(value)
}

// 4096 bytes leave one trailing byte: the last sextet must have four zero
// padding bits. Reject aliases, data URLs and oversized payloads before decoding.
function validImage(value: unknown): value is string {
  if (typeof value !== 'string' || value.length !== 5464 || !/^[A-Za-z0-9+/]{5461}[AQgw]==$/.test(value)) return false
  const rgba = atob(value)
  for (let i = 3; i < rgba.length; i += 4) if (rgba.charCodeAt(i)) return true
  return false
}

type TargetSchema = 3 | 4 | 5
const keys = Object.keys(targetDefaults.normal)
const v4Keys = [...keys, 'glow']
const v3Keys = v4Keys.filter(k => k !== 'symbol' && k !== 'custom')
function indicator(value: unknown, state: State, schema: TargetSchema): Indicator {
  const v = fields(value, schema === 3 ? v3Keys : schema === 4 ? v4Keys : keys)
  const invalid = (key: keyof Indicator | 'glow') => failure(
    'Недопустимый параметр индикатора цели: ' + state + '.' + key,
    'Invalid target indicator setting: ' + state + '.' + key)
  function integer(key: 'size' | 'stroke' | 'opacity' | 'glow', min: number, max: number) {
    const n = v[key]
    if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) throw invalid(key)
    return n
  }
  function color(key: 'color' | 'strokeColor') {
    const s = v[key]
    if (typeof s !== 'string' || !/^#[0-9a-f]{6}$/i.test(s)) throw invalid(key)
    return s.toUpperCase()
  }
  const symbol = schema === 3 ? 'standard' : v.symbol
  const custom = schema === 3 ? null : v.custom
  if (!isSymbol(symbol, schema)) throw invalid('symbol')
  if (custom === null) {
    if (symbol === 'custom') throw invalid('custom')
  } else if (!validImage(custom)) throw invalid('custom')
  if (typeof v.visible !== 'boolean') throw invalid('visible')
  if (schema !== 5) integer('glow', 0, 100) // Validate before discarding the retired effect.
  return Object.freeze({
    symbol, custom,
    visible: v.visible, color: v.color === null ? null : color('color'), opacity: integer('opacity', 0, 100),
    size: integer('size', 6, 16), stroke: integer('stroke', 0, 2),
    strokeColor: color('strokeColor'),
  })
}

export function parseTargets(value: unknown, schema: TargetSchema = 5): TargetSettings {
  const record = fields(value, states)
  return Object.freeze({
    normal: indicator(record.normal, 'normal', schema),
    target: indicator(record.target, 'target', schema),
    attack: indicator(record.attack, 'attack', schema),
  })
}
