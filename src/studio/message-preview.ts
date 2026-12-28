import type { Cells } from 'datelier/sdk'
import type { GameLanguage } from '../game-language.ts'
import { catalogue, type MessageEvent } from '../system-messages/catalogue.ts'
import { generateMessages, type MessageRule } from '../system-messages/presets.ts'
import { profileFor, type MessagePreset } from '../system-messages/profiles.ts'
import type { EventSettings, GroupSettings, MessageSettings } from '../system-messages/settings.ts'
import type { Localized, Position } from '../system-messages/reference.ts'

export const positions = [1,2,3,4,5,6,7,8] as const
export type Screen = Exclude<MessageRule['screen'], false | undefined>
export interface Appearance {
  chat: string
  color: string
  screen: Screen | undefined
}
export interface PreviewRow {
  entry: MessageEvent
  current: Appearance | undefined
  standard: Appearance
  result: Appearance
  changed: boolean
  changes: { chat:boolean; color:boolean; screen:boolean }
}

function fromFile(row: Cells): Appearance {
  const component = (key: string) => Number(row[key]).toString(16).padStart(2,'0')
  const color = ('#' + component('colorR') + component('colorG') + component('colorB')).toUpperCase()
  const position = positions.find(n => n === row.position)
  const screen = position && row.subMessage ? {
    text:String(row.subMessage), position, duration:Number(row.duration), speed:row.speed === 1 ? 1 as const : 0 as const,
  } : undefined
  return { chat:String(row.message), color, screen }
}

export function defaultScreen(entry: MessageEvent, lang: GameLanguage, preset:MessagePreset = 'standard'): Screen | undefined {
  const template = profileFor(preset).get(entry.id)?.screen ?? entry.suggestion ?? entry.native
  if (!template) return
  const { position,duration,speed } = template
  return { text:template[lang], position, duration, speed }
}

// Preview the same sparse rules as the writer. A previously applied version
// belongs to "current", never to the base of the next edit.
export function buildPreview(lang: GameLanguage, settings: MessageSettings,
  current: ReadonlyMap<number,Cells> = new Map(), base: ReadonlyMap<number,Cells> = new Map()) {
  const rules = new Map(generateMessages(lang,settings).map(rule => [rule.id,rule]))
  const rows = new Map<number,PreviewRow>()
  for (const entry of catalogue) {
    if (!entry.editable) continue
    const { id } = entry
    const standard = { chat:entry.original[lang], color:entry.color, screen:entry.native && defaultScreen(entry,lang) }
    const live = current.get(id), source = base.get(id), rule = rules.get(id)
    const start = source ? fromFile(source) : standard
    const result = {
      chat:rule?.message ?? start.chat, color:rule?.color ?? start.color,
      screen:rule?.screen === false ? undefined : rule?.screen ?? start.screen,
    }
    const changes = {
      chat: result.chat !== start.chat,
      color: result.color.toUpperCase() !== start.color,
      screen: result.screen?.position !== start.screen?.position || result.screen?.text !== start.screen?.text ||
        result.screen?.duration !== start.screen?.duration || result.screen?.speed !== start.screen?.speed,
    }
    rows.set(id,{entry,standard,current:live && fromFile(live),result,changes,changed:Object.values(changes).some(Boolean)})
  }
  return rows
}

export function translated(text: Partial<Localized> | undefined, lang: GameLanguage, value: string) {
  const result = {...text}
  if (value) result[lang] = value
  else delete result[lang]
  return Object.keys(result).length ? result : undefined
}

// undefined removes an override; false explicitly disables an inherited option.
type Patch<T> = { [K in keyof T]?: T[K] | undefined }
export function editEvent(settings: MessageSettings, id: number, patch: Patch<Omit<EventSettings,'id'>> | null): MessageSettings {
  const {events = [], ...rest} = settings
  const next = events.filter(e => e.id !== id)
  if (patch) {
    const {color,short,message,screen} = {...events.find(e => e.id === id),...patch}
    const event:EventSettings = {id,...(color && {color}),...(short !== undefined && {short}),
      ...(message && {message}),...(screen !== undefined && {screen})}
    if (Object.keys(event).length > 1) next.push(event)
  }
  return next.length ? {...rest,events:next.sort((a,b) => a.id-b.id)} : rest
}

export function editGroup(settings: MessageSettings, group: GroupSettings['group'], options: Omit<GroupSettings,'group'>): MessageSettings {
  const {groups = [],...rest} = settings
  const next = groups.filter(g => g.group !== group)
  if (Object.keys(options).length) next.push({group,...options})
  return next.length ? {...rest,groups:next.sort((a,b) => a.group.localeCompare(b.group))} : rest
}

const samples: Record<number, readonly string[]> = {
  323:['7'],1435:['Soulshot'],2050:['Eclipse'],
  28:['2 450'],29:['Soulshot','50'],30:['Vesper Sword'],45:['14 520'],52:['2 450'],53:['Spiritshot','50'],
  54:['Vesper Sword'],95:['14 520','640'],139:['','Sleep'],331:['640'],362:['1 254'],369:['6','Vesper Sword'],
  371:['6','Vesper Sword'],686:['350'],936:['Healing Potion'],1492:['30'],1657:['','8'],1658:['','6'],
  3259:['14 520','4 520','640','120'],6011:['14 520','640','25'],6508:['Haste','Selene'],
  6509:['Selene','Astra','Eclipse'],6510:['Selene','Astra','Eclipse'],6519:['Anchor'],
  6528:['Arcane Shield','1 200'],6529:['680','Astra'],6530:['Arcane Shield','680'],
}

export function example(entry: MessageEvent, text: string) {
  const numeric = entry.topic === 'healing' || entry.topic === 'damage' || entry.id === 35
  const values = samples[entry.id] ?? (numeric ? ['842','842'] : ['Haste','2','15','30'])
  return text.replace(/\$([cs])(\d+)/g, (_,kind:string,index:string) =>
    kind === 'c' ? 'Astra' : values[Number(index)-1] ?? '1')
}

export function screenAt(value: number): Position {
  const position = positions.find(p => p === value)
  if (!position) throw new RangeError('Invalid notification position')
  return position
}
