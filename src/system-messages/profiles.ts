import { catalogue, roleFor, type MessageEvent, type Style } from './catalogue.ts'
import { legacyProfiles, type LegacyPreset } from './legacy-profiles.ts'
import type { Localized, Position, ScreenTemplate } from './reference.ts'
import { combatText, compactText, huntText, type Wording } from './wording.ts'

export const presetNames = Object.freeze(['standard','compact','combat','hunt'] as const)
export type CurrentPreset = typeof presetNames[number]
export type MessagePreset = CurrentPreset | LegacyPreset
export const allPresetNames = Object.freeze([...presetNames, ...Object.keys(legacyProfiles) as LegacyPreset[]])
export const isCurrent = (name:string):name is CurrentPreset => presetNames.some(p => p === name)
export const isPreset = (name:unknown):name is MessagePreset =>
  typeof name === 'string' && (isCurrent(name) || Object.hasOwn(legacyProfiles,name))

type Alert = readonly [position:Position, seconds:number, ru:string, en:string]
interface Design {
  readonly colors: Readonly<Partial<Record<Style | number,string>>>
  readonly chat: Wording
  readonly suggested?: readonly number[]
  readonly alerts: Readonly<Partial<Record<number,Alert>>>
}

const compact:Design = {
  // Subdued routine traffic, warm failures and separate HP / MP / CP hues.
  colors:{
    use:'#B7BAC8', cooldown:'#A9BED7', experience:'#C6B3EA', loot:'#E9C681', progress:'#A9E9A3',
    incoming:'#FFAC98', critical:'#FFE17F', defense:'#9CC8E5', miss:'#E4B38B', barrier:'#89C8E7',
    effect:'#94DCC4', removed:'#E8A6BA', target:'#E7C690', interruption:'#FF958C',
    resources:'#FF958C', supplies:'#E5B27C', inventory:'#F3A87C', assist:'#A2DBFF',
    kill:'#9ED69C', death:'#F1A2A2', pointsWon:'#9ED69C', pointsLost:'#F1A2A2',
    items:'#F3A87C', matches:'#A2DBFF', siege:'#F3C887', battleState:'#A9BED7',
    1066:'#8FDBAC',1067:'#8FDBAC',1068:'#86C8FF',1069:'#86C8FF',1405:'#EAC678',1406:'#EAC678',
  },
  chat:compactText,
  alerts:{},
}

const combat:Design = {
  colors:{
    target:'#FFC273', resources:'#FF837B', interruption:'#FF706B', cooldown:'#73E4DA',
    incoming:'#FF96AE', defense:'#CEACFF', miss:'#EABB87', critical:'#FFE17E', barrier:'#83BEFF',
    effect:'#8ED7FF', removed:'#FF928D', assist:'#FFE080', death:'#FF7975', kill:'#9AF493',
    olympiad:'#F7CB85', pointsWon:'#98EC99', pointsLost:'#FF8C81',
    242:'#FFC273', 323:'#80DBFF', 2016:'#99E8B4', items:'#FF986E',
    matches:'#9CE1E2', 1493:'#FF986E', 1505:'#F7CB85',
    283:'#FFB06E', 284:'#98E8BB', 287:'#FF6965', 2050:'#FF846A',
    27:'#FF6965', 111:'#D5AEFF', 139:'#FF948A', 181:'#FF8673', 1299:'#FFE574',
    1595:'#8DE997', 6519:'#8ACFFF', 1280:'#74D5FF', 749:'#FF9F88', 3256:'#FF716C',
    1066:'#7CE4A6',1067:'#7CE4A6',1068:'#75BCFF',1069:'#75BCFF',1405:'#FFD17B',1406:'#FFD17B',
  },
  chat:combatText,
  suggested:[110,111,242,283,284,287,323,1435,1493,1503,1504,1505,1913,1914,2016,2050,2156,2303,2304,2305,2408],
  // Center: interrupted actions only. Top: target, outcome and score.
  // Left: defenses. Lower right: buff and cooldown feedback.
  alerts:{
    23:[6,1,'Мало HP','Low HP'],24:[6,1,'Мало MP','Low MP'],
    27:[5,2,'Каст прерван','Cast interrupted'],
    139:[2,2,'$s2 не прошло','$s2 resisted'],
    140:[6,2,'Умение отключено: мало MP','Skill off: low MP'],
    181:[5,1,'Цели не видно','No line of sight'],
    610:[6,2,'Отмена: мало HP','Canceled: low HP'],
    748:[5,1,'Каст отменён: далеко','Cast canceled: out of range'],
    749:[8,2,'- $s1','- $s1'],
    1299:[2,2,'Каст $c1 прерван',"$c1's cast interrupted"],
    1492:[2,2,'На арену через $s1 с','Arena in $s1 s'],
    1595:[2,1,'$s1: успех','$s1 succeeded'],
    1657:[2,4,'$c1: +$s2 очк. Олимпиады','$c1: +$s2 Olympiad pts'],
    1658:[2,4,'$c1: -$s2 очк. Олимпиады','$c1: -$s2 Olympiad pts'],
    2344:[2,2,'Вас убил $c1','Killed by $c1'],2345:[2,2,'Вы убили $c1','You killed $c1'],
    2429:[2,3,'Ассист: $c1','Focus: $c1'],
    3256:[5,2,'Мистический щит снят: MP 0','Arcane Shield off: 0 MP'],
    6519:[4,2,'Отражено: $s1','Reflected: $s1'],
  },
}

const hunt:Design = {
  colors:{
    loot:'#A8EFA7',experience:'#F6B36F',progress:'#FFE16F',supplies:'#FFAE7A',inventory:'#FF776B',
    companion:'#B7B6FF', items:'#FF867A',24:'#83C8FF',28:'#FFDA69',52:'#FFDA69',331:'#F2C998',
    369:'#FFC4F8',371:'#FFC4F8',612:'#91EE7B',1597:'#FDA18E',137:'#FFA174',1123:'#FF867A',
  },
  chat:huntText,
  suggested:[338,531,1435,1520,2156],
  // XP and every individual pickup stay in chat. Reserve HUD space for
  // milestones, Spoil feedback and conditions that can stop the next pull.
  alerts:{
    24:[8,2,'Не хватает MP','Not enough MP'],
    96:[2,3,'Новый уровень!','Level up!'],
    112:[6,3,'Стрелы закончились','Out of arrows'],
    129:[2,3,'Инвентарь полон','Inventory full'],
    422:[2,3,'Превышен вес','Weight limit exceeded'],
    612:[6,2,'Spoil: успех','Spoil succeeded'],
    1597:[6,2,'Spoil: неудача','Spoil failed'],
    1700:[8,2,'Питомец/слуга: мало зарядов духа','Pet/servitor: low on spiritshots'],
    1701:[8,2,'Питомец/слуга: мало зарядов души','Pet/servitor: low on soulshots'],
    2226:[6,3,'Не хватает болтов','Not enough bolts'],
  },
}

const designs:Record<CurrentPreset,Design> = {
  standard:{colors:{},chat:{},alerts:{}},compact,combat,hunt,
}

interface Parameters {
  readonly color: string | undefined
  readonly chat: Localized | undefined
  readonly screen: ScreenTemplate | undefined
}

function parameters(preset:MessagePreset, entry:MessageEvent):Parameters {
  const {id,style} = entry
  if (!isCurrent(preset)) {
    const old = legacyProfiles[preset]
    return {
      color:style && old.colors.includes(style) ? old.palette[roleFor(style)] : undefined,
      chat:style && old.chat.includes(style) ? entry.short : undefined,
      screen:old.alerts.includes(id) ? entry.suggestion : undefined,
    }
  }
  const design = designs[preset]
  const words = design.chat[id], alert = design.alerts[id]
  return {
    color:design.colors[id] ?? (style && design.colors[style]),
    chat:words && {ru:words[0],en:words[1]},
    screen:alert ? {position:alert[0],duration:alert[1],speed:0,ru:alert[2],en:alert[3]} :
      design.suggested?.includes(id) ? entry.suggestion : undefined,
  }
}

const cache = new Map<MessagePreset,ReadonlyMap<number,Parameters>>()
export function profileFor(preset:MessagePreset) {
  let profile = cache.get(preset)
  if (!profile) {
    profile = new Map(catalogue.filter(e=>e.editable).map(e=>[e.id,parameters(preset,e)]))
    cache.set(preset,profile)
  }
  return profile
}

export function shortVariant(entry:MessageEvent,preset:MessagePreset) {
  const selected = profileFor(preset).get(entry.id)?.chat ?? entry.short
  if (selected || !isCurrent(preset)) return selected
  return profileFor('compact').get(entry.id)?.chat
}

export function hasShortVariant(entry:MessageEvent) {
  return !!entry.short || presetNames.some(p=>!!designs[p].chat[entry.id])
}
