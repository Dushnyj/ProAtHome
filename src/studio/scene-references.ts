import { ensureThemeGroups } from '../theme/references.ts'
import type { ThemeGroup } from '../theme/settings.ts'
import type { Scene } from './theme-scenes.ts'

// The initial desktop already has the HUD, panel, chat and radar. Include
// alternate widget states, not just the controls visible on the first frame.
const extra: Record<Scene, readonly ThemeGroup[]> = {
  overview: [], hud: [], radar: [], shortcuts: [],
  windows: ['controls', 'windows'],
  inventory: ['controls', 'inventory'],
  controls: ['controls', 'windows'],
  community: ['controls', 'community'],
  services: ['controls', 'community'],
  achievements: ['controls', 'community', 'achievements'],
  exchange: ['controls', 'exchange'],
  olympiad: ['controls', 'olympiad'],
  abilities: ['controls', 'special'],
  special: ['controls', 'special'],
  signs: ['controls', 'special'],
  tooltips: ['controls', 'windows'],
  npc: ['controls'],
  options: ['controls'],
  character: ['controls'],
  macros: ['controls', 'inventory'],
  enchant: ['controls', 'inventory', 'windows'],
  augmentation: ['controls', 'inventory', 'windows'],
  crafting: ['controls', 'inventory'],
  mail: ['controls'],
  trade: ['controls', 'inventory'],
  warehouse: ['controls', 'inventory'],
  world: ['controls', 'windows'],
  rewards: ['controls', 'inventory', 'windows'],
  extraPanels: ['controls'],
  flightBars: ['controls', 'shortcuts'],
}

export function ensureSceneReferences(scene: Scene) {
  return ensureThemeGroups(extra[scene])
}
