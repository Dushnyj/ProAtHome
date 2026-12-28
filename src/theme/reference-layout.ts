import type { Material, ThemeFile } from './material-index.ts'

// These are families of materials, including all of their animation, hover,
// pressed and mip states. Each physical texture belongs to exactly one pack.
export function referencePack(m: Material) {
  const folder = m.path.split('.', 1)[0]!.toLowerCase()
  switch (m.group) {
    case 'hud': return 'hud'
    case 'windows':
      if (['frames', 'divider', 'windows', 'groupbox'].includes(folder)) return 'hud'
      if (folder === 'chatwnd') return 'desktop'
      break
    case 'controls':
      if (folder === 'frames' || folder === 'misc') return 'hud'
      if (folder === 'shortcutwnd') return 'panel'
      if (['icon', 'scrydetimerwnd', 'chatwnd', 'framectrl', 'msn', 'scrollbar', 'control'].includes(folder))
        return 'desktop'
      break
    case 'shortcuts':
      if (folder !== 'flightshipctrlwnd') return 'panel'
      break
    case 'inventory':
      if (folder === 'itemwindow') return 'panel'
      break
    case 'radar': case 'services': return 'desktop'
  }
  return m.file + '-' + m.group
}

export const previewPacks = {
  hud: ['hud'],
  shortcuts: ['hud', 'panel'],
  overview: ['hud', 'panel', 'desktop'],
} as const
export type PreviewScope = keyof typeof previewPacks
export type PackScope = PreviewScope | 'all' | ThemeFile

export function groupReferences(materials: readonly Material[]) {
  const result = new Map<string, Material[]>()
  for (const material of materials) {
    const name = referencePack(material)
    const group = result.get(name)
    if (group) group.push(material)
    else result.set(name, [material])
  }
  return result
}

export function referenceSpan(m: Material) {
  const last = m.mips?.at(-1) ?? m
  return last.offset + last.length - m.offset
}

export type ReferenceSource =
  | { single: string }
  | { parts: Record<string, () => Promise<{ default: string }>> }
