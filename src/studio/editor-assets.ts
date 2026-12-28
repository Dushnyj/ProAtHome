import type { Mod } from './mods.ts'
import type { PreviewScope } from '../theme/reference-layout.ts'

export const editorPacks: Partial<Record<Mod, PreviewScope>> = {
  bars: 'hud', triggers: 'hud', highlights: 'shortcuts', theme: 'overview', systemMessages: 'overview',
}

export interface EditorManifest {
  files: [url: string, gzipBytes: number][]
  editors: Record<Mod, number[]>
}
