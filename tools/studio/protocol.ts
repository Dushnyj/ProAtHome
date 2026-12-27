import type { Settings } from '../../src/cooldown/index.ts'
import type { MarkerSettings } from '../../src/marker/settings.ts'
import type { SharedEdit } from '../../src/theme/package.ts'
import type { SkinView } from '../../src/theme/index.ts'
import type { ThemeFile } from '../../src/theme/materials.ts'
import type { BarView } from './bar-skin.ts'
import type { Indicator, State, TargetSettings } from '../../src/targets/settings.ts'
import type { HighlightSettings, StudioTrack, TrackSettings } from '../../src/highlight/settings.ts'
import type { HighlightFile } from '../../src/theme/plan.ts'
import type { MacroSettings } from '../../src/macro-icons/settings.ts'

export interface MacroFrames {
  base: readonly Uint8Array[]
  installed: readonly Uint8Array[]
  standard: readonly boolean[]
}
export type HighlightFrames = Map<StudioTrack, { base: Uint8Array; current: Uint8Array; standard: boolean }>

export type Request =
  | { kind: 'open-marker'; seq: number; bytes: Uint8Array | undefined; current: Uint8Array | undefined; reuseBase: boolean }
  | { kind: 'preview-marker'; seq: number; settings: MarkerSettings | null }
  | { kind: 'match-marker'; seq: number; settings: MarkerSettings }
  | { kind: 'build-marker'; seq: number; bytes: Uint8Array; settings: MarkerSettings }
  | { kind: 'open-shared'; file: ThemeFile; seq: number; bytes: Uint8Array | undefined; current: Uint8Array | undefined }
  | { kind: 'build-shared'; file: ThemeFile; seq: number; settings: SharedEdit }
  | { kind: 'import-icon'; seq: number; file: File }
  | { kind: 'open'; seq: number; bytes: Uint8Array | undefined; current: Uint8Array | undefined }
  | { kind: 'preview-targets'; seq: number; settings: TargetSettings | null }
  | { kind: 'preview-symbols'; seq: number; state: State; indicator: Indicator }
  | { kind: 'paint'; seq: number; settings: Settings | null; frame: number; needBase: boolean }
  | { kind: 'still'; seq: number; settings: Settings | null; frame: number }
  | { kind: 'match-highlights'; seq: number; file: HighlightFile; settings: HighlightSettings }
  | { kind: 'match-macros'; seq: number; settings: MacroSettings }
  | { kind: 'preview-highlights'; seq: number; track: StudioTrack; entry: TrackSettings | null }
  | { kind: 'build'; seq: number; settings: Settings | null; highlights: HighlightSettings | null }
export type Reply =
  | { kind: 'marker'; seq: number; standard: boolean; base: Uint8Array | undefined; installed: Uint8Array | undefined }
  | { kind: 'marker-image'; seq: number; bytes: Uint8Array }
  | { kind: 'marker-match'; seq: number; matches: boolean }
  | { kind: 'highlight-match'; seq: number; matches: boolean }
  | { kind: 'macro-match'; seq: number; matches: boolean }
  | { kind: 'highlight-frames'; seq: number; bytes: Uint8Array }
  | { kind: 'targets'; seq: number; standard: boolean; skin: SkinView | undefined; installed: Uint8Array | undefined }
  | { kind: 'theme'; seq: number; standard: boolean; skin: SkinView | undefined }
  | { kind: 'shared'; seq: number; standard: boolean; skin: SkinView | undefined; base: BarView | undefined; installed: BarView | undefined }
  | { kind: 'vitality'; seq: number; standard: boolean; skin: SkinView | undefined; base: Uint8Array | undefined; installed: Uint8Array | undefined; highlights: HighlightFrames; macros: MacroFrames | undefined; offline: boolean }
  | { kind: 'icon'; seq: number; custom: string }
  | { kind: 'indicators'; seq: number; bytes: Uint8Array }
  | { kind: 'ready'; seq: number; standard: boolean; installed: Uint8Array | undefined; highlights: HighlightFrames; retained: boolean }
  | { kind: 'base'; seq: number; bytes: Uint8Array }
  | { kind: 'one'; seq: number; frame: number; bytes: Uint8Array }
  | { kind: 'chunk' | 'built'; seq: number; bytes: Uint8Array }
  | { kind: 'error'; seq: number; ru: string; en: string }
