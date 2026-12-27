import { ScenePainter, type Hit, type SceneOptions, type Texture } from './scene-draw.ts'
import { hudLayers, radar, radarSettings, shortcutsLayer } from './scene-game.ts'
import { controls, inventory, messages, windows } from './scene-windows.ts'

import { character, npc, options, tooltips } from './scene-dialogs.ts'
import { augmentation, crafting, enchant, macros } from './scene-crafting.ts'
import { mail, trade, warehouse } from './scene-commerce.ts'
import { community, services, servicesBar, achievements } from './scene-community.ts'
import { exchange } from './scene-exchange.ts'
import { abilities, special } from './scene-special.ts'
import { signs } from './scene-signs.ts'
import { olympiad } from './scene-olympiad.ts'
import { world } from './scene-map.ts'
import { desktopRewards, rewards } from './scene-rewards.ts'
import { desktop } from './scene-layout.ts'
import { chat } from './window-geometry.ts'
import { extraPanels, flightBars } from './scene-extra-panels.ts'

export type { Hit, SceneOptions, Texture }
export const scenes = ['overview', 'windows', 'inventory', 'radar', 'shortcuts', 'hud', 'controls'] as const
export const additional = { tooltips, npc, options, character, macros, enchant, augmentation, crafting, mail, trade, warehouse,
  world, rewards, extraPanels, flightBars, community, services, achievements, exchange, olympiad, abilities, special, signs }
export type ExtraScene = keyof typeof additional
export type Scene = typeof scenes[number] | ExtraScene

const defaults: SceneOptions = {
  x: -1, y: -1, pressed: false, vertical: false, rows: 3, rotation: 0, zoom: 1,
  offsets: new Map(), hidden: new Set(), front: '',
}

// The caller owns the background, side-by-side clipping and zoom. Geometry is
// always in native client pixels, independent of resolution and device scale.
export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, texture: Texture, options: SceneOptions): Hit[] {
  const p = new ScenePainter(ctx, texture, options)
  switch (scene) {
    case 'overview':
      hudLayers(p, false)
      radar(p, desktop.width - 205, 0)
      messages(p, 0, desktop.height - chat.height + 2)
      shortcutsLayer(p, true)
      desktopRewards(p)
      servicesBar(p, desktop.width / 2 + 380 - 98, desktop.height - 26)
      break
    case 'windows': windows(p); break
    case 'inventory': inventory(p, 165, 70); break
    case 'radar':
      radar(p, 230, 183, true)
      radarSettings(p)
      break
    case 'shortcuts': shortcutsLayer(p); break
    case 'hud': hudLayers(p, true); break
    case 'controls': controls(p); break
    default: additional[scene](p)
  }
  return p.draw(scene === 'overview')
}

// A 1:1 crop of the actual header and side rails. No text is baked into the
// sample: its accessible HTML label occupies the same title strip.
export function drawMini(ctx: CanvasRenderingContext2D, texture: Texture) {
  const p = new ScenePainter(ctx, texture, defaults)
  const { width, height } = ctx.canvas
  ctx.save()
  ctx.clearRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = false
  p.pane(width, 124, '', true, false)
  ctx.restore()
}
