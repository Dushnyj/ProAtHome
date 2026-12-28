import { ensureSceneReferences } from './scene-references.ts'
import { ScenePainter, type Hit, type SceneOptions, type Texture } from './scene-draw.ts'
import { hudLayers, radar, radarSettings, shortcutsLayer } from './scene-game.ts'
import { messages } from './scene-chat.ts'
import { servicesBar } from './scene-services.ts'
import { desktopRewards, rewards } from './scene-rewards.ts'
import { desktop } from './scene-layout.ts'
import { chat } from './window-geometry.ts'

export type { Hit, SceneOptions, Texture }
export const scenes = ['overview', 'windows', 'inventory', 'radar', 'shortcuts', 'hud', 'controls'] as const
type Paint = (p: ScenePainter) => void

// Keep the initial desktop independent of the window, board and map atlases.
// Several scenes share a module; the module loader caches it across tabs.
const windows = () => import('./scene-windows.ts')
const dialogs = () => import('./scene-dialogs.ts')
const crafting = () => import('./scene-crafting.ts')
const commerce = () => import('./scene-commerce.ts')
const panels = () => import('./scene-extra-panels.ts')
const board = () => import('./scene-community.ts')
const special = () => import('./scene-special.ts')
export const additional = {
  tooltips: async () => (await dialogs()).tooltips,
  npc: async () => (await dialogs()).npc,
  options: async () => (await dialogs()).options,
  character: async () => (await dialogs()).character,
  macros: async () => (await crafting()).macros,
  enchant: async () => (await crafting()).enchant,
  augmentation: async () => (await crafting()).augmentation,
  crafting: async () => (await crafting()).crafting,
  mail: async () => (await commerce()).mail,
  trade: async () => (await commerce()).trade,
  warehouse: async () => (await commerce()).warehouse,
  world: async () => {
    const map = await import('./scene-map.ts')
    await map.prepareMap()
    return map.world
  },
  rewards: async () => rewards,
  extraPanels: async () => (await panels()).extraPanels,
  flightBars: async () => (await panels()).flightBars,
  community: async () => (await board()).community,
  services: async () => (await board()).services,
  achievements: async () => (await board()).achievements,
  exchange: async () => (await import('./scene-exchange.ts')).exchange,
  olympiad: async () => (await import('./scene-olympiad.ts')).olympiad,
  abilities: async () => (await special()).abilities,
  special: async () => (await special()).special,
  signs: async () => (await import('./scene-signs.ts')).signs,
}
export type ExtraScene = keyof typeof additional
export type Scene = typeof scenes[number] | ExtraScene

const loaders: Record<Exclude<Scene, 'overview'>, () => Promise<Paint>> = {
  ...additional,
  windows: async () => (await windows()).windows,
  inventory: async () => {
    const { inventory } = await windows()
    return p => inventory(p, 165, 70)
  },
  radar: async () => p => {
    radar(p, 230, 183, true)
    radarSettings(p)
  },
  shortcuts: async () => shortcutsLayer,
  hud: async () => p => hudLayers(p, true),
  controls: async () => (await windows()).controls,
}

function overview(p: ScenePainter) {
  hudLayers(p, false)
  radar(p, desktop.width - 205, 0)
  messages(p, 0, desktop.height - chat.height + 2)
  shortcutsLayer(p, true)
  desktopRewards(p)
  servicesBar(p, desktop.width / 2 + 380 - 98, desktop.height - 26)
}

const painters: Partial<Record<Scene, Paint>> = { overview }
export async function prepareScene(scene: Scene) {
  if (scene === 'overview' || painters[scene]) return
  const [paint] = await Promise.all([loaders[scene](), ensureSceneReferences(scene)])
  painters[scene] = paint
}

const defaults: SceneOptions = {
  x: -1, y: -1, pressed: false, vertical: false, rows: 3, rotation: 0, zoom: 1,
  offsets: new Map(), hidden: new Set(), front: '',
}

// The caller owns the background, side-by-side clipping and zoom. Geometry is
// always in native client pixels, independent of resolution and device scale.
export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, texture: Texture, options: SceneOptions): Hit[] {
  const p = new ScenePainter(ctx, texture, options)
  const paint = painters[scene]
  if (!paint) throw new Error('Scene not prepared: ' + scene)
  paint(p)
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
