import themeStock from '../../src/theme/stock.json' with { type: 'json' }
import markerArt from '../../assets/marker/artwork.json' with { type: 'json' }
import highlightStock from '../../assets/highlight/stock.json' with { type: 'json' }
import macroReference from '../../src/macro-icons/stock.json' with { type: 'json' }
import macroArmor from '../../assets/macros/armor.json' with {type:'json'}
import macroProfessions from '../../assets/macros/professions.json' with {type:'json'}
import { macroStock } from '../../src/macro-icons/render.ts'
import type { MacroSettings } from '../../src/macro-icons/settings.ts'
import type { Settings } from '../../src/cooldown/index.ts'
import type { MarkerSettings } from '../../src/marker/settings.ts'
import { studioTracksFor, type HighlightSettings, type StudioTrack, type TrackSettings } from '../../src/highlight/settings.ts'
import type { HighlightFile } from '../../src/theme/plan.ts'
import type { SharedEdit } from '../../src/theme/package.ts'
import type { SkinView } from '../../src/theme/index.ts'
import type { ThemeFile } from '../../src/theme/materials.ts'
import type { BarView } from './bar-skin.ts'
import type { Indicator, State, TargetSettings } from '../../src/targets/settings.ts'
import { frameBytes, totalFrames } from '../../src/cooldown/profile.ts'
import type { HighlightFrames, Request, Reply } from './protocol.ts'
import { errorText, failure } from '../../src/messages.ts'
import { locale, tr } from './i18n.ts'
declare const STUDIO_WORKER: string

export class Engine {
  readonly worker: Worker
  private seq = 0
  private paintId = 0
  private cacheKey = ''
  private showBase = false
  private waiting = new Map<number, { resolve: (r: Reply) => void; reject: (e: Error) => void }>()
  private failure?: Error
  private readonly frames = new Uint8Array(totalFrames * frameBytes)
  private start = 0
  private count = 0
  original: Uint8Array | undefined
  private installed: Uint8Array | undefined
  private installedTargets: Uint8Array | undefined
  standard = true
  retainedSkillFrames = false
  markerStandard = true
  markerBase: Uint8Array | undefined
  markerInstalled: Uint8Array | undefined
  targetsStandard = true
  barsStandard = true
  vitalityStandard = true
  readonly themeStandard = { chat: true, community: true, tabs: true, olympiad: true }
  vitalityBase: Uint8Array | undefined
  vitalityInstalled: Uint8Array | undefined
  macrosAvailable = true
  macroBase: readonly Uint8Array[] = macroStock
  macroInstalled: readonly Uint8Array[] = macroStock
  macroStandard: readonly boolean[] = macroStock.map(() => true)
  barsBase: BarView | undefined
  barsInstalled: BarView | undefined
  changed: () => void = () => { }
  report: (message: string) => void = () => { }

  constructor() {
    const url = URL.createObjectURL(new Blob([
      'const THEME_STOCK=', JSON.stringify(themeStock), ', MARKER_ART=', JSON.stringify(markerArt),
      ', HIGHLIGHT_STOCK=', JSON.stringify(highlightStock), ', MACRO_STOCK=', JSON.stringify(macroReference),
      ', MACRO_ARMOR=', JSON.stringify(macroArmor), ', MACRO_PROFESSIONS=', JSON.stringify(macroProfessions), ';', STUDIO_WORKER,
    ], { type: 'text/javascript' }))
    try { this.worker = new Worker(url) }
    finally { URL.revokeObjectURL(url) }
    this.worker.onerror = this.worker.onmessageerror = () => {
      const error = this.failure = failure('Обработчик UTX остановился. Перезагрузите страницу.', 'The UTX worker stopped. Reload this page.')
      for (const entry of this.waiting.values()) entry.reject(error)
      this.waiting.clear()
      this.report(errorText(error, locale()))
    }
    this.worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const task = this.waiting.get(data.seq)
      if (task) {
        this.waiting.delete(data.seq)
        if (data.kind === 'error') task.reject(failure(data.ru, data.en))
        else task.resolve(data)
      } else if (data.seq === this.paintId) {
        if (data.kind === 'base') this.original = data.bytes
        if (data.kind === 'error') { this.cacheKey = ''; this.report(tr(data.ru, data.en)) }
        if (data.kind === 'chunk') {
          // A single worker sends each epoch in order. Never expose stale bytes
          // beyond the valid prefix when a slider starts a replacement render.
          this.frames.set(data.bytes, this.count * frameBytes)
          this.count += data.bytes.length / frameBytes
        }
        this.changed()
      }
    }
  }

  private send(request: Request) {
    return new Promise<Reply>((resolve, reject) => {
      if (this.failure) throw this.failure
      this.waiting.set(request.seq, { resolve, reject })
      try { this.worker.postMessage(request) }
      catch (e) { this.waiting.delete(request.seq); reject(e) }
    })
  }
  readonly skins = new Map<ThemeFile, SkinView>()
  readonly highlights: HighlightFrames = new Map()
  private updateHighlights(file: HighlightFile, frames: HighlightFrames) {
    // Refresh only the owner being replaced. The other UTX can remain open.
    for (const track of studioTracksFor(file)) {
      const view = frames.get(track)
      if (view) this.highlights.set(track, view)
      else this.highlights.delete(track)
    }
  }
  async highlightsMatch(file: HighlightFile, settings: HighlightSettings) {
    const reply = await this.send({ kind: 'match-highlights', file, seq: ++this.seq, settings })
    return reply.kind === 'highlight-match' && reply.matches
  }
  async macrosMatch(settings: MacroSettings) {
    const reply = await this.send({ kind: 'match-macros', seq: ++this.seq, settings })
    return reply.kind === 'macro-match' && reply.matches
  }
  async highlightFrames(track: StudioTrack, entry: TrackSettings | null) {
    const reply = await this.send({ kind: 'preview-highlights', seq: ++this.seq, track, entry })
    if (reply.kind !== 'highlight-frames') throw failure('Ошибка предпросмотра подсветки.', 'Could not preview the highlight.')
    return reply.bytes
  }
  async openMarker(bytes?: Uint8Array, current?: Uint8Array, reuseBase = false) {
    const reply = await this.send({ kind: 'open-marker', seq: ++this.seq, bytes, current, reuseBase })
    if (reply.kind !== 'marker') throw failure('Ошибка открытия UTX.', 'Could not open UTX.')
    this.markerStandard = reply.standard
    this.markerBase = reply.base
    this.markerInstalled = reply.installed ?? reply.base
  }
  async markerPreview(settings: MarkerSettings | null) {
    const reply = await this.send({ kind: 'preview-marker', seq: ++this.seq, settings })
    if (reply.kind !== 'marker-image') throw failure('Ошибка предпросмотра.', 'Could not load preview.')
    return reply.bytes
  }
  async markerMatches(settings: MarkerSettings) {
    const reply = await this.send({ kind: 'match-marker', seq: ++this.seq, settings })
    return reply.kind === 'marker-match' && reply.matches
  }
  async buildMarker(bytes: Uint8Array, settings: MarkerSettings) {
    const reply = await this.send({ kind: 'build-marker', seq: ++this.seq, bytes, settings })
    if (reply.kind !== 'built') throw failure('Не удалось собрать UTX.', 'Could not build UTX.')
    return reply.bytes
  }
  async openShared(file: ThemeFile, bytes?: Uint8Array, current?: Uint8Array) {
    const reply = await this.send({ kind: 'open-shared', file, seq: ++this.seq, bytes, current })
    if (reply.kind === 'targets') {
      this.targetsStandard = reply.standard
      this.installedTargets = reply.installed
    } else if (reply.kind === 'theme' && (file === 'chat' || file === 'community' || file === 'tabs' || file === 'olympiad')) {
      this.themeStandard[file] = reply.standard
    } else if (reply.kind === 'vitality') {
      this.updateHighlights('vitality', reply.highlights)
      this.vitalityStandard = reply.standard
      this.vitalityBase = reply.base
      this.vitalityInstalled = reply.installed ?? reply.base
      this.macrosAvailable = reply.offline || !!reply.macros
      this.macroBase = reply.macros?.base ?? macroStock
      this.macroInstalled = reply.macros?.installed ?? macroStock
      this.macroStandard = reply.macros?.standard ?? macroStock.map(() => reply.offline)
    } else if (reply.kind === 'shared') {
      this.barsStandard = reply.standard
      this.barsBase = reply.base
      this.barsInstalled = reply.installed ?? reply.base
    } else throw failure('Ошибка открытия UTX.', 'Could not open UTX.')
    if (reply.skin) this.skins.set(file, reply.skin)
    else this.skins.delete(file)
  }
  async buildShared(file: ThemeFile, settings: SharedEdit) {
    const reply = await this.send({ kind: 'build-shared', file, seq: ++this.seq, settings })
    if (reply.kind !== 'built') throw failure('Не удалось собрать UTX.', 'Could not build UTX.')
    return reply.bytes
  }
  async currentIndicators() {
    return this.installedTargets ?? this.targetImages(null)
  }
  async importIcon(file: File) {
    const reply = await this.send({ kind: 'import-icon', seq: ++this.seq, file })
    if (reply.kind !== 'icon') throw failure('Не удалось загрузить иконку.', 'Could not load the icon.')
    return reply.custom
  }
  async symbolImages(state: State, indicator: Indicator) {
    const reply = await this.send({ kind: 'preview-symbols', seq: ++this.seq, state, indicator })
    if (reply.kind !== 'indicators') throw failure('Ошибка предпросмотра.', 'Could not load preview.')
    return reply.bytes
  }
  async targetImages(settings: TargetSettings | null) {
    const reply = await this.send({ kind: 'preview-targets', seq: ++this.seq, settings })
    if (reply.kind !== 'indicators') throw failure('Ошибка предпросмотра.', 'Could not load preview.')
    return reply.bytes
  }
  async open(bytes?: Uint8Array, current?: Uint8Array) {
    this.cacheKey = ''
    this.paintId = 0
    this.original = undefined
    this.count = 0
    const reply = await this.send({ kind: 'open', seq: ++this.seq, bytes, current })
    if (reply.kind !== 'ready') throw failure('Ошибка открытия UTX.', 'Could not open the UTX file.')
    this.updateHighlights('cooldown', reply.highlights)
    this.retainedSkillFrames = reply.retained
    this.standard = reply.standard
    this.installed = reply.installed
  }
  async build(settings: Settings | null, highlights: HighlightSettings | null = null) {
    const reply = await this.send({ kind: 'build', seq: ++this.seq, settings, highlights })
    if (reply.kind !== 'built') throw failure('Не удалось собрать UTX.', 'Could not build the UTX file.')
    return reply.bytes
  }
  currentFrame(frame: number) {
    return this.installed?.subarray(frame * frameBytes, (frame + 1) * frameBytes) ?? this.stillImage(null, frame)
  }
  async stillImage(settings: Settings | null, frame = 169) {
    const reply = await this.send({ kind: 'still', frame, seq: ++this.seq, settings })
    if (reply.kind !== 'one') throw failure('Не удалось показать образец.', 'Could not show the preview.')
    return reply.bytes
  }
  render(settings: Settings | null, frame: number) {
    const key = JSON.stringify(settings)
    if (this.cacheKey === key) return
    this.cacheKey = key
    this.start = frame
    this.count = 0
    this.paintId = ++this.seq
    this.showBase = !settings
    if (!this.showBase || !this.original) {
      this.worker.postMessage({ kind: 'paint', seq: this.paintId, frame, settings, needBase: !this.original } satisfies Request)
    }
  }
  get ready() { return this.showBase ? !!this.original : this.count === totalFrames }
  frame(frame: number, current = false) {
    if (current || this.showBase) {
      const frames = current ? this.installed ?? this.original : this.original
      return frames?.subarray(frame * frameBytes, (frame + 1) * frameBytes)
    }
    const offset = (frame - this.start + totalFrames) % totalFrames
    if (offset >= this.count) return
    return this.frames.subarray(offset * frameBytes, (offset + 1) * frameBytes)
  }
}
