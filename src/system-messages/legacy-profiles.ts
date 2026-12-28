// Frozen semantics for v16 sets, imports and history created before the
// three task-specific presets. Never expose these as new editor choices.
import type { Style, Role } from './catalogue.ts'

const styleNames:readonly Style[] = [
  'target','conditions','resources','interruption','cooldown','incoming','defense','miss','critical',
  'barrier','healing','effect','removed','use','supplies','loot','experience','progress','inventory',
  'companion','death','kill','clan','olympiad','pointsWon','pointsLost','assist',
]

type Palette = Readonly<Record<Role, string>>
const classic: Palette = {
  warning: '#FFD27C',
  danger: '#FF837A',
  muted: '#C1B093',
  damage: '#FFA18D',
  success: '#94DF88',
  accent: '#FFE28B',
  defense: '#88CAFF',
  healing: '#8FE0CE',
  loot: '#E9C686',
}

const moon: Palette = {
  warning: '#FFD18C',
  danger: '#FF8C9C',
  muted: '#AAAEC9',
  damage: '#FFAC99',
  success: '#7CE1C6',
  accent: '#CCB5FF',
  defense: '#99C8FF',
  healing: '#8FE4DC',
  loot: '#EAD19C',
}

const soft: Palette = {
  warning: '#E2C79F',
  danger: '#F29595',
  muted: '#ADB0BC',
  damage: '#E8B1AA',
  success: '#BADDCB',
  accent: '#EBE3FF',
  defense: '#BFD2E3',
  healing: '#BCDAD6',
  loot: '#DCCBB0',
}

const combat: Palette = {
  warning: '#FFC65E',
  danger: '#FF706B',
  muted: '#B8BDC9',
  damage: '#FF9083',
  success: '#77ECAA',
  accent: '#FFDB70',
  defense: '#80C9FF',
  healing: '#8CE4DF',
  loot: '#E2C18A',
}

interface Profile {
  readonly palette: Palette
  readonly colors: readonly Style[]
  readonly chat: readonly Style[]
  readonly alerts: readonly number[]
}

export const legacyProfiles: Record<'classic' | 'moon' | 'minimal' | 'pvp' | 'olympiad' | 'pve' | 'support' | 'quiet', Profile> = {
  classic: {
    palette: classic,
    colors: ['conditions', 'resources', 'defense', 'critical', 'supplies', 'inventory', 'companion', 'death', 'kill', 'pointsWon', 'pointsLost'],
    chat: [],
    alerts: [],
  },
  moon: {
    palette: moon,
    colors: styleNames,
    chat: styleNames,
    alerts: [23, 24, 27, 140, 610, 3256],
  },
  minimal: {
    palette: soft,
    colors: ['conditions', 'resources', 'interruption', 'miss', 'use', 'experience', 'death', 'kill'],
    chat: styleNames,
    alerts: [27, 3256],
  },
  pvp: {
    palette: combat,
    colors: ['target', 'conditions', 'resources', 'interruption', 'cooldown', 'incoming', 'defense', 'miss', 'critical', 'barrier', 'effect', 'removed', 'use', 'death', 'kill', 'clan'],
    chat: ['target', 'resources', 'interruption', 'cooldown', 'incoming', 'defense', 'miss', 'critical', 'barrier', 'effect', 'removed', 'use', 'death', 'kill'],
    alerts: [23, 24, 27, 140, 181, 610, 748, 2344, 2345, 3256],
  },
  olympiad: {
    palette: combat,
    colors: ['target', 'conditions', 'resources', 'interruption', 'cooldown', 'incoming', 'defense', 'miss', 'critical', 'barrier', 'effect', 'removed', 'use', 'olympiad', 'pointsWon', 'pointsLost'],
    chat: ['target', 'resources', 'interruption', 'cooldown', 'incoming', 'defense', 'miss', 'critical', 'barrier', 'effect', 'removed', 'use', 'olympiad', 'pointsWon', 'pointsLost'],
    alerts: [23, 24, 27, 140, 181, 610, 748, 1492, 1507, 1508, 1509, 1657, 1658, 3256],
  },
  pve: {
    palette: classic,
    colors: ['cooldown', 'defense', 'critical', 'use', 'supplies', 'loot', 'experience', 'progress', 'inventory', 'companion'],
    chat: ['cooldown', 'defense', 'critical', 'use', 'supplies', 'loot', 'experience', 'progress', 'inventory', 'companion'],
    alerts: [96, 112, 129, 338, 422, 531, 1520, 1700, 1701, 2226],
  },
  support: {
    palette: moon,
    colors: ['target', 'resources', 'interruption', 'cooldown', 'healing', 'effect', 'removed', 'use', 'assist'],
    chat: ['target', 'resources', 'interruption', 'cooldown', 'healing', 'effect', 'removed', 'use', 'assist'],
    alerts: [24, 27, 140, 181, 748, 2429, 3256],
  },
  quiet: {
    palette: soft,
    colors: ['cooldown', 'use', 'experience'],
    chat: ['cooldown', 'use', 'experience'],
    alerts: [],
  },
}

export type LegacyPreset = keyof typeof legacyProfiles
