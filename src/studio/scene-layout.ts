import type { Scene } from './theme-scenes.ts'

// Physical client area, excluding the Windows caption and borders. Unlike
// a scene of individual windows the desktop has its own fixed aspect ratio.
export const desktop = { width: 1900, height: 1000 } as const
// The layout uses the same texel grid as the packages. Shrink only when
// the visible windows themselves do not fit, not to fit empty scenery.
const extents: Record<Scene, readonly [number, number]> = {
  overview: [desktop.width, desktop.height], windows: [870, 550], controls: [704, 488],
  radar: [498, 236], inventory: [606, 444], hud: [700, 420], shortcuts: [550, 332],
  tooltips: [660, 300], npc: [362, 456], options: [596, 440], character: [340, 550],
  macros: [585, 442], enchant: [820, 530], augmentation: [862, 420], crafting: [850, 462],
  mail: [830, 532], trade: [836, 532], warehouse: [551, 448],
  world: [836, 636], rewards: [895, 420], extraPanels: [708, 524], flightBars: [550, 316],
  community: [824, 616], services: [830, 456], achievements: [824, 616],
  exchange: [1246, 757], olympiad: [668, 420], abilities: [1000, 734], special: [1012, 400], signs: [326, 456],
}

export function viewport(scene: Scene, vertical: boolean, w: number, h: number, scale: string) {
  const [minW, minH] = scene === 'shortcuts' && vertical ? [346, 538] as const : extents[scene]
  const ratio = scale === 'fit' ? Math.min(1, w / minW, h / minH) : Number(scale)
  const width = scene === 'overview' ? minW : Math.max(minW, Math.floor(w / ratio))
  const height = scene === 'overview' ? minH : Math.max(minH, Math.floor(h / ratio))
  // Round the native texel grid only. CSS accepts fractional dimensions;
  // rounding each axis again would stretch the rendered frame in Fit mode.
  return { width, height, cssWidth: ratio * width, cssHeight: ratio * height }
}

// Root windows can be moved by a player. Keep them anchored to the edge
// or center of the example desktop; their internal anchors never scale.
export function origin(id: string, overview: boolean, w: number, h: number) {
  const dx = w - (overview ? desktop.width : 900), dy = h - (overview ? desktop.height : 550)
  const mx = Math.floor(dx / 2), my = Math.floor(dy / 2)
  if (!overview) return [mx, my] as const
  switch (id) {
    case 'reward-clock':
    case 'radar': return [dx, 0] as const
    case 'notifications':
    case 'menu-strip': return [dx, dy] as const
    case 'target': return [mx, 0] as const
    case 'system-chat':
    case 'chat': return [0, dy] as const
    case 'services':
    case 'shortcuts': return [mx, dy] as const
    default: return [0, 0] as const
  }
}
