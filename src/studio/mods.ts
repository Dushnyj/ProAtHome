import type { Snapshot } from '../sets/index.ts'
import { parseSnapshot } from '../sets/index.ts'
import { filename as cooldownFile } from '../cooldown/profile.ts'
import { filename as targetsFile } from '../targets/profile.ts'
import { standardSettings } from '../cooldown/settings.ts'
import { filename as markerFile } from '../marker/profile.ts'
import { standardMarker } from '../marker/settings.ts'
import { standardBar } from '../bars/settings.ts'
import { demoVitality, filename as vitalityFile } from '../bars/vitality-render.ts'
import { demoBars } from '../bars/render.ts'
import { filename as barsFile } from '../bars/profile.ts'
import { filename as chatFile } from '../theme/chat-profile.ts'
import { extraProfiles, isExtra } from '../theme/extra-profile.ts'
import { layers, layerKey, wantsGauges, wantsTheme, highlightKey, highlightLayer, wantsHighlights, wantsMacros } from '../theme/plan.ts'
import { studioTracksFor, type StudioTrack, type HighlightSettings } from '../highlight/settings.ts'
import { trackName } from './highlight-labels.ts'
import * as deploy from '../deploy/index.ts'
import type { Engine } from './engine.ts'
import { tr } from './i18n.ts'

const single = ['cooldown', 'targets', 'bars'] as const
export const mods = [...single, 'theme', 'marker', 'highlights', 'skillIcons', 'triggers', 'macros', 'systemMessages'] as const
export type Mod = typeof mods[number]
export const packages = [...single, 'vitality', 'chat', 'community', 'tabs', 'olympiad', 'marker'] as const
export type PackageId = typeof packages[number]
export const editorFor = (id: PackageId): Mod => id === 'vitality' ? 'bars' : id === 'chat' || isExtra(id) ? 'theme' : id
export const filenames: Record<PackageId, string> = {
  cooldown: cooldownFile, marker: markerFile, targets: targetsFile, bars: barsFile, vitality: vitalityFile, chat: chatFile,
  community: extraProfiles.community.filename, tabs: extraProfiles.tabs.filename, olympiad: extraProfiles.olympiad.filename,
}
export const shared = (id: PackageId) => id !== 'cooldown' && id !== 'marker'
const hasHighlights = (id: PackageId) => id === 'cooldown' || id === 'vitality'
function highlightTitle(id: PackageId, settings?: HighlightSettings | null) {
  if (!settings || !hasHighlights(id)) return ''
  const names = studioTracksFor(id).filter(track => settings[track].enabled).map(trackName)
  return tr('Подсветка: ', 'Highlights: ') + names.join(' / ')
}
export const owns = (mod: Mod, id: PackageId) => mod === 'highlights' ? hasHighlights(id) :
  mod === 'macros' ? id === 'vitality' :
  mod === 'theme' ? shared(id) : editorFor(id) === mod
export const modTitle = (mod: Mod | PackageId) => ({
  theme: tr('Темы окон', 'Window themes'),
  cooldown: tr('Перезарядка умений', 'Skill cooldown'),
  highlights: tr('Подсветка умений и зарядов', 'Skill and shot highlights'),
  skillIcons: tr('Иконки умений', 'Skill icons'),
  triggers: tr('Триггеры', 'Triggers'),
  macros: tr('Иконки макросов', 'Macro icons'),
  systemMessages: tr('Системные сообщения', 'System messages'),
  marker: tr('Метка перемещения', 'Movement marker'),
  targets: tr('Индикаторы цели', 'Target indicators'),
  bars: tr('Полоски HP / MP / CP / Опыт', 'HP / MP / CP / EXP bars'),
  vitality: tr('Виталити', 'Vitality'),
  chat: tr('Чат', 'Chat'),
  community: tr('Сообщество', 'Community'), tabs: tr('Вкладки профилей', 'Profile tabs'),
  olympiad: tr('Олимпиада', 'Olympiad'),
})[mod]
export const switches = { cooldown: 'enabled', targets: 'targetsEnabled', bars: 'barsEnabled', theme: 'themeEnabled',
  marker: 'markerEnabled', highlights: 'highlightsEnabled', skillIcons: 'skillIconsEnabled',
  triggers:'triggersEnabled', macros:'macrosEnabled', systemMessages:'systemMessagesEnabled' } as const
export const enabled = (mod: PackageId | Mod, set: Snapshot) => mod === 'vitality'
  ? set.barsEnabled && !standardBar(set.bars.vitality) : mod === 'chat' || isExtra(mod) ? wantsTheme(mod, set) : set[switches[mod]]

export function decoded(value: unknown) {
  try { return value ? parseSnapshot(value) : undefined } catch { return undefined }
}

export class Resource {
  readonly mod: PackageId
  readonly ops: typeof deploy.targets
  readonly filename: string
  private engine: Engine
  private outdatedPreview = false
  view: deploy.Deployment | undefined
  copy: Uint8Array | undefined
  issue: unknown
  unverified = false
  constructor(mod: PackageId, engine: Engine) {
    this.mod = mod
    this.ops = mod === 'cooldown' ? deploy : deploy[mod]
    this.filename = filenames[mod]
    this.engine = engine
  }
  get standard() {
    switch (this.mod) {
      case 'bars': return this.engine.barsStandard
      case 'vitality': return this.engine.vitalityStandard
      case 'chat': case 'community': case 'tabs': case 'olympiad': return this.engine.themeStandard[this.mod]
      case 'targets': return this.engine.targetsStandard
      case 'cooldown': return this.engine.standard
      case 'marker': return this.engine.markerStandard
    }
  }
  get connected() { return !!(this.view || this.copy) }
  get blocked() { return this.unverified || this.view?.state === 'interrupted' }
  get applied() { return decoded(this.view?.applied) }
  clear() {
    this.unverified = false
    this.outdatedPreview = false
    this.view = this.copy = this.issue = undefined
  }
  async open(bytes?: Uint8Array, current?: Uint8Array) {
    if (this.mod === 'marker') return this.engine.openMarker(bytes, current)
    return shared(this.mod) ? this.engine.openShared(this.mod, bytes, current) : this.engine.open(bytes, current)
  }
  async load(next: deploy.Deployment) {
    // Keep the rollback image independent of the live comparison. Only send
    // a second package to the SDK when the disk and backup really differ.
    if (this.view?.baseHash !== next.baseHash || this.view.currentHash !== next.currentHash ||
        this.view.state === 'interrupted' || next.state === 'interrupted') {
      // An interrupted write may have left an unreadable package. Keep the
      // journal accessible without presenting backup pixels as the live file.
      const current = next.state !== 'interrupted' && next.currentHash !== next.baseHash ? next.current : undefined
      // When only the result changed, don't copy a further 102 MiB of
      // unchanged backup to the worker or ask the SDK to index it again.
      if (this.mod === 'marker' && this.view?.baseHash === next.baseHash) {
        await this.engine.openMarker(undefined, current, true)
      } else await this.open(next.base, current)
    }
    this.outdatedPreview = false
    const applied = decoded(next.applied)
    if (this.mod === 'marker' && applied?.markerEnabled) {
      // A match must include the mip chain, not just the visible top map.
      this.outdatedPreview = !await this.engine.markerMatches(applied.marker)
    }
    if (this.mod === 'targets' && applied?.targetsEnabled) {
      // A set saved by an older build can have identical controls but different
      // embedded artwork. Do not mark the corrected preset as already applied.
      const [actual, expected] = await Promise.all([
        this.engine.currentIndicators(), this.engine.targetImages(applied.targets),
      ])
      this.outdatedPreview = actual.some((value, i) => value !== expected[i])
    }
    if (this.mod === 'bars' && applied && wantsGauges(this.mod, applied)) {
      const expected = demoBars(applied.bars)
      this.outdatedPreview = this.engine.barsInstalled?.fill.some((value, i) => value !== expected[i]) ?? true
    }
    if (this.mod === 'vitality' && applied && wantsGauges(this.mod, applied)) {
      const expected = demoVitality(applied.bars.vitality, this.engine.vitalityBase)
      this.outdatedPreview = this.engine.vitalityInstalled?.some((value, i) => value !== expected[i]) ?? true
    }
    if (shared(this.mod) && applied?.themeEnabled && !this.outdatedPreview) {
      const [{ forFile, matchLevels, previewMaterial }, { stockPixels }] = await Promise.all([
        import('../theme/index.ts'), import('../theme/materials.ts'),
      ])
      const { ensureThemePacks } = await import('../theme/references.ts')
      await ensureThemePacks(this.mod)
      const skin = this.engine.skins.get(this.mod)
      const current = skin?.current
      this.outdatedPreview = forFile(this.mod).some(m => {
        if (!applied.theme.groups[m.group]) return false
        if (m.mips?.length) return !skin || !matchLevels(m, applied.theme, skin.currentMips)
        const actual = current?.get(m.path) ?? stockPixels(m)
        const expected = previewMaterial(m, applied.theme)
        return actual !== expected && expected.some((b, i) => actual[i] !== b)
      })
    }
    if (hasHighlights(this.mod) && applied && wantsHighlights(this.mod, applied) && !this.outdatedPreview) {
      // The renderer may have changed without changing the saved settings.
      // Compare native tracks, not unrelated materials or just one RGBA sample.
      this.outdatedPreview = !await this.engine.highlightsMatch(this.mod, applied.highlights)
    }
    if (this.mod === 'vitality' && applied && wantsMacros(applied) && !this.outdatedPreview)
      this.outdatedPreview = !this.engine.macrosAvailable || !await this.engine.macrosMatch(applied.macros)
    this.view = next
    this.unverified = false
    this.issue = undefined
  }
  required(set: Snapshot) {
    if (this.mod === 'vitality' && wantsMacros(set)) return true
    if (hasHighlights(this.mod) && wantsHighlights(this.mod, set)) return true
    if (!shared(this.mod)) return enabled(this.mod, set)
    return (this.mod === 'targets' && set.targetsEnabled) || wantsGauges(this.mod, set) || wantsTheme(this.mod, set)
  }
  missingMacros(set: Snapshot) {
    return this.mod === 'vitality' && this.connected && wantsMacros(set) && !this.engine.macrosAvailable
  }
  missingHighlights(set: Snapshot): StudioTrack[] {
    if (!this.connected || !set.highlightsEnabled || !hasHighlights(this.mod)) return []
    return studioTracksFor(this.mod).filter(k => set.highlights[k].enabled && !this.engine.highlights.has(k))
  }
  private skillLayers(set: Snapshot) {
    const cooldown = set.enabled && !(this.standard && standardSettings(set.settings)) ? set.settings : null
    const highlights = highlightLayer('cooldown', set, this.engine.highlights)
    return { cooldown, highlights }
  }
  private composition(set: Snapshot) {
    if (!shared(this.mod)) throw Error('Not a shared package')
    return layers(this.mod, set, this.standard, this.engine.skins.get(this.mod)?.base, this.engine.highlights, this.engine.macroStandard)
  }
  contents(set: Snapshot) {
    if (this.mod === 'marker') return modTitle(this.mod)
    if (this.mod === 'cooldown') {
      const { cooldown, highlights } = this.skillLayers(set)
      const title = [cooldown && modTitle('cooldown'), highlightTitle(this.mod, highlights)].filter(Boolean).join(' · ')
      return !title && this.engine.retainedSkillFrames ? tr('Восстановить кадры умений', 'Restore skill frames') : title
    }
    const { gauges, theme, targets, highlights, macros } = this.composition(set)
    const bars = this.mod === 'bars' ? tr('Полоски', 'Bars') : modTitle('vitality')
    return [targets && modTitle('targets'), gauges && bars, theme && modTitle('theme'),
      highlightTitle(this.mod, highlights), macros && modTitle('macros')].filter(Boolean).join(' · ')
  }
  async build(set: Snapshot) {
    if (this.mod === 'marker') {
      const base = this.view?.base ?? this.copy
      if (!base) throw new Error(tr('Сначала откройте файл.', 'Open the package first.'))
      return this.engine.buildMarker(base, set.marker)
    }
    if (this.mod === 'cooldown') {
      const { cooldown, highlights } = this.skillLayers(set)
      return this.engine.build(cooldown, highlights)
    }
    return this.engine.buildShared(this.mod, this.composition(set))
  }
  matches(set: Snapshot) {
    if (this.outdatedPreview) return false
    const a = this.applied
    if (!a) return false
    if (shared(this.mod)) {
      return layerKey(this.mod, this.composition(a)) === layerKey(this.mod, this.composition(set))
    }
    if (this.mod === 'marker') {
      return a.markerEnabled && set.markerEnabled && JSON.stringify(a.marker) === JSON.stringify(set.marker)
    }
    const key = (s: Snapshot) => {
      const { cooldown, highlights } = this.skillLayers(s)
      return JSON.stringify([cooldown, highlightKey('cooldown', highlights)])
    }
    return key(a) === key(set)
  }
  usesBase(set: Snapshot) {
    if (shared(this.mod)) {
      const { gauges, theme, targets, highlights, macros } = this.composition(set)
      return !gauges && !theme && !targets && !highlights && !macros
    }
    if (this.mod === 'marker') return !set.markerEnabled || (this.standard && standardMarker(set.marker))
    const { cooldown, highlights } = this.skillLayers(set)
    return !cooldown && !highlights && !this.engine.retainedSkillFrames
  }
  changeFor(set: Snapshot): 'apply' | 'restore' | undefined {
    if (this.matches(set)) return
    if (!this.usesBase(set)) return 'apply'
    if (this.view?.canRestore) return 'restore'
    return
  }
}

// One active set, independent of the currently displayed editor.
export function plan(resources: readonly Resource[], set: Snapshot) {
  const changes = resources.filter(r => r.changeFor(set))
  const blocked = resources.some(r => !r.copy && (
    r.blocked || (r.required(set) && !r.view) || r.missingHighlights(set).length > 0 || r.missingMacros(set) ||
    (!!r.view?.applied && !r.applied)))
  return { changes, blocked, applied: !blocked && !changes.length && resources.some(r => r.matches(set)) }
}
