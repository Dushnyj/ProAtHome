import type { GameLanguage } from '../game-language.ts'
import { catalogue, type MessageEvent } from './catalogue.ts'
import { profileFor, shortVariant } from './profiles.ts'
import { checkLanguage, parseSettings, type EventSettings, type MessageSettings } from './settings.ts'
import type { Position } from './reference.ts'

export { parseSettings } from './settings.ts'
export { presetNames } from './profiles.ts'

export interface MessageRule {
  readonly id: number
  readonly color?: string
  readonly message?: string
  readonly screen?: false | Readonly<{ position: Position; duration: number; speed: 0 | 1; text: string }>
}

function notification(entry: MessageEvent, lang: GameLanguage, override: EventSettings['screen'],
  group: boolean | undefined, preset: MessageEvent['suggestion']) {
  const template = preset ?? entry.suggestion ?? entry.native
  if (!template) return undefined
  const local = typeof override === 'object' ? override : undefined
  const customized = local && (local.text?.[lang] !== undefined || local.position !== undefined ||
    local.duration !== undefined || local.speed !== undefined)
  const selected = typeof override === 'boolean' ? override : local?.enabled ?? (customized ? true : group)
  if (selected === false) return false
  if (!selected && !preset) return undefined
  return {
    position: local?.position ?? template.position,
    duration: local?.duration ?? template.duration,
    speed: local?.speed ?? template.speed,
    text: local?.text?.[lang] ?? template[lang],
  }
}

/** A sparse plan, never the entire file. In particular a preset does not turn
 * off other HUD messages. Explicit "off" is distinct from inheritance. */
export function generateMessages(lang: GameLanguage, input: MessageSettings): MessageRule[] {
  checkLanguage(lang)
  const settings = parseSettings(input)
  const profile = profileFor(settings.preset)
  const groups = new Map(settings.groups?.map(g => [g.group, g]))
  const events = new Map(settings.events?.map(e => [e.id, e]))
  const rules: MessageRule[] = []
  for (const entry of catalogue) {
    if (!entry.editable) continue
    const { id, style } = entry
    const group = style && groups.get(style)
    const event = events.get(id)
    const base = profile.get(id)!
    const color = event?.color ?? group?.color ?? base.color
    const short = event?.short ?? group?.short ?? !!base.chat
    const message = event?.message?.[lang] ?? (short ? shortVariant(entry,settings.preset)?.[lang] : undefined)
    const screen = notification(entry, lang, event?.screen, group?.screen, base.screen)
    if (color || message || screen !== undefined) rules.push({
      id, ...(color && { color }), ...(message && { message }), ...(screen !== undefined && { screen }),
    })
  }
  return rules
}
