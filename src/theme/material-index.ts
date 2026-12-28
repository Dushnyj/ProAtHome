import { failure } from '../messages.ts'
import layers from './layers.json' with { type: 'json' }
import { finishes, themeFiles, type Finish, type ThemeFile } from './catalog.ts'
import { themeGroups, type OpacityKey, type ThemeGroup } from './settings.ts'

export type { ThemeFile } from './catalog.ts'
export interface Material {
  readonly file: ThemeFile
  readonly path: string
  readonly width: number
  readonly height: number
  readonly format: 'RGBA8' | 'DXT1' | 'DXT3' | 'DXT5'
  readonly group: ThemeGroup
  readonly finish: Finish | undefined
  readonly opacityKey: OpacityKey | undefined
  readonly split: readonly number[]
  readonly offset: number
  readonly length: number
  readonly mips?: readonly { offset: number; length: number }[]
}

// One owner per physical texture. The planner, the renderer and the editor
// all consult this mapping. Decals, title caps and status glyphs never fade.
function surface(group: ThemeGroup, path: string, finish?: Finish): OpacityKey | undefined {
  switch (group) {
    case 'exchange':
    case 'special':
      if (finish === 'track') return 'tracks'
      if (finish === 'socket') return 'slot'
      if (finish === 'serverPanel' && !path.endsWith('WE_TopImg')) return 'panel'
      break
    case 'community':
      if (finish === 'serverPanel') return 'panel'
      break
    case 'olympiad': return 'panel'
    case 'windows':
      if (path.startsWith('ChatWnd.')) return 'chat'
      if (path.endsWith('_TooltipBG') || path.startsWith('ToolTip.')) return 'tips'
      if (finish === 'parchment') return 'panel'
      if (/^(Windows|GroupBox)\./.test(path)) return 'panel'
      break
    case 'hud':
      if (/^(Gauges|StatusWnd)\.Gauge_/i.test(path)) return 'tracks'
      if (path.startsWith('Windows.')) return 'hud'
      break
    case 'shortcuts':
      if (/^ItemWindow\.|\.shotbg_/i.test(path)) return 'cells'
      if (/^Windows\.|GroupBox/i.test(path)) return 'shortcuts'
      break
    case 'inventory':
      if (/SlotBox/i.test(path) || finish === 'socket' || finish === 'reward') return 'slot'
      break
    case 'radar':
      if (/_(Highlight|EmptyBg|GroupBox|FlightStateBg|Altitude_Bg|OptionBg)$/i.test(path)) return 'radar'
      break
  }
  return undefined
}

export const materials: readonly Material[] = Object.freeze(layers.map(layer => {
  const { format } = layer
  const file = themeFiles.find(k => k === layer.file)
  const finish = finishes.find(k => k === layer.finish)
  const group = themeGroups.find(g => g === layer.group)
  if (!file || !group || (layer.finish && !finish) ||
      (format !== 'RGBA8' && format !== 'DXT1' && format !== 'DXT3' && format !== 'DXT5')) {
    throw failure('Неверный профиль окон.', 'Invalid window texture profile.')
  }
  const opacityKey = surface(group, layer.path, finish)
  return Object.freeze({ ...layer, file, format, group, finish, opacityKey, split: Object.freeze(layer.split) })
}))

export const forFile = (file: ThemeFile) => materials.filter(m => m.file === file)
