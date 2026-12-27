import { failure } from '../messages.ts'

export const iconFrames = ['none', 'line', 'double', 'corners', 'bevel'] as const
export const iconPositions = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'] as const

/** Re-edit from the unstyled RGBA image, never from a previous composite.
 * Lengths are in 32 px coordinates, including when the base is a 64 px talent. */
export interface IconDesign {
  readonly base: string
  readonly frame: typeof iconFrames[number]
  readonly frameColor: string
  readonly frameWidth: number
  readonly text: string
  readonly textColor: string
  readonly textSize: number
  readonly position: typeof iconPositions[number]
  readonly outline: boolean
  readonly plate: number
  readonly plateColor: string
  readonly background: string
  readonly opacity: number
  readonly scale: number
  readonly tintColor: string
  readonly tint: number
}

const keys = [
  'base', 'frame', 'frameColor', 'frameWidth', 'text', 'textColor', 'textSize', 'position',
  'outline', 'plate', 'plateColor', 'background', 'opacity', 'scale', 'tintColor', 'tint',
] as const satisfies readonly (keyof IconDesign)[]
const invalid = () => failure('Некорректное оформление иконки.', 'Invalid icon design.')

function color(value: unknown) {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw invalid()
  return value
}

function integer(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw invalid()
  return value
}

function choice<T extends string>(value: unknown, values: readonly T[]): T {
  const found = values.find(v => v === value)
  if (found === undefined) throw invalid()
  return found
}

export function parseIconDesign(value: unknown, readBase: (input: unknown) => string): IconDesign {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== keys.length)
    throw invalid()
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(value, key)
    if (!field?.enumerable || !('value' in field)) throw invalid()
  }
  const v = value as Record<string, unknown>
  if (typeof v.text !== 'string' || v.text.length > 8 || /[\p{Cc}\p{Cs}\u2028\u2029]/u.test(v.text) ||
      typeof v.outline !== 'boolean') throw invalid()
  return Object.freeze({
    base: readBase(v.base), frame: choice(v.frame, iconFrames), frameColor: color(v.frameColor),
    frameWidth: integer(v.frameWidth, 1, 3), text: v.text, textColor: color(v.textColor),
    textSize: integer(v.textSize, 7, 16), position: choice(v.position, iconPositions), outline: v.outline,
    plate: integer(v.plate, 0, 100), plateColor: color(v.plateColor), background: color(v.background),
    opacity: integer(v.opacity, 0, 100), scale: integer(v.scale, 50, 100),
    tintColor: color(v.tintColor), tint: integer(v.tint, 0, 100),
  })
}

export function sameIconDesign(a: IconDesign | undefined, b: IconDesign | undefined) {
  return a === b || (a !== undefined && b !== undefined && keys.every(key => a[key] === b[key]))
}
