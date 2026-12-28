import type { Snapshot } from '../sets/index.ts'
import { standardBar, standardBars } from '../bars/settings.ts'
import { states, standardIndicator, untouchedIndicator } from '../targets/settings.ts'
import { styleDefaults, standardTheme, type ThemeSettings } from './settings.ts'
import type { ThemeFile } from './materials.ts'
import type { SharedEdit } from './package.ts'
import type { Skin } from './index.ts'
import { forFile } from './material-index.ts'
import { highlightDefaults, isStandardTrack, styleFor, studioTracksFor, type HighlightSettings, type Track } from '../highlight/settings.ts'

export type HighlightFile = 'cooldown' | 'vitality'
type HighlightBase = ReadonlyMap<Track, { standard: boolean }>

export function wantsHighlights(file: HighlightFile, set: Snapshot) {
  return set.highlightsEnabled && studioTracksFor(file).some(track => set.highlights[track].enabled)
}

export function wantsMacros(set: Snapshot) {
  return set.macrosEnabled && set.macros.slots.length > 0
}

// Standard is an explicit reset only over a modified source. No selected
// series means that the entire overlay layer is left to the user's backup.
export function highlightLayer(file: HighlightFile, set: Snapshot, base?: HighlightBase) {
  if (!set.highlightsEnabled) return null
  let selected: HighlightSettings | null = null
  for (const track of studioTracksFor(file)) {
    const entry = set.highlights[track]
    if (!entry.enabled || (isStandardTrack(entry) && base?.get(track)?.standard)) continue
    selected ??= { ...highlightDefaults }
    selected[track] = entry
  }
  return selected
}

export function highlightKey(file: HighlightFile, edits?: HighlightSettings | null) {
  if (!edits) return null
  return studioTracksFor(file).map(track => {
    const entry = edits[track]
    return entry.enabled ? [entry.preset, styleFor(track, entry)] : null
  })
}

export function wantsGauges(file: ThemeFile, set: Snapshot) {
  if ((file !== 'bars' && file !== 'vitality') || !set.barsEnabled) return false
  const life = !standardBar(set.bars.vitality)
  return file === 'vitality' ? life : !(life && standardBars(set.bars))
}

export function wantsTheme(file: ThemeFile, set: Snapshot) {
  return set.themeEnabled && forFile(file).some(m => set.theme.groups[m.group])
}

// A file only depends on the sliders for the surfaces it actually owns.
// For example, changing radar glass must not create another chat history entry.
function activeStyle(file: ThemeFile, theme: ThemeSettings) {
  const { preset } = theme
  const style = theme.styles[preset]
  const owned = forFile(file).filter(m => theme.groups[m.group])
  const selected = new Set(owned.map(m => m.group))
  const opacity = { ...styleDefaults.opacity }
  for (const { opacityKey } of owned) if (opacityKey) opacity[opacityKey] = style.opacity[opacityKey]
  const colors = selected.has('inventory') || selected.has('shortcuts') || selected.has('exchange') ||
    selected.has('special') || selected.has('community') || (file !== 'targets' && selected.has('windows'))
    ? style.colors : { ...style.colors, slot: null }
  return { selected: [...selected], style: { colors, opacity } }
}

// null is deliberately NOT the stock preset. It means retain the user's
// previous bytes, even if they came from a completely different skin.
export function layers(file: ThemeFile, set: Snapshot, standard: boolean, base?: Skin,
  highlightBase?: HighlightBase, macroStandard?: readonly boolean[]): SharedEdit {
  const changeBars = wantsGauges(file, set) && !(file === 'bars' && standard && standardBars(set.bars))
  const { style } = activeStyle(file, set.theme)
  const theme = { ...set.theme, styles: { ...set.theme.styles, [set.theme.preset]: style } }
  const changeTheme = wantsTheme(file, set) && (!standardTheme(theme) || !base ||
    forFile(file).some(m => set.theme.groups[m.group] && base.has(m.path)))
  const result: SharedEdit = { gauges: changeBars ? set.bars : null, theme: changeTheme ? theme : null }
  if (file === 'vitality') {
    const highlights = highlightLayer(file, set, highlightBase)
    if (highlights) result.highlights = highlights
    if (wantsMacros(set)) {
      // An omitted slot retains the backup. A stock reset is redundant only
      // when the original native blocks already match the reference.
      const slots = set.macros.slots.filter(m => m.image !== null || !macroStandard?.[m.slot - 1])
      if (slots.length) result.macros = { slots }
    }
  }
  if (file === 'targets' && set.targetsEnabled && states.some(state =>
    !untouchedIndicator(set.targets[state]) && !(standard && standardIndicator(set.targets[state])))) {
    result.targets = set.targets
  }
  return result
}

// Unused palettes, disabled groups on another package and the identity of the
// set do not change any pixels. Do not write a package just for a new label.
export function layerKey(file: ThemeFile, { gauges, theme, targets, highlights, macros }: SharedEdit) {
  const bars = gauges && (file === 'vitality' ? gauges.vitality :
    [gauges.main, gauges.linked.party ? null : gauges.party, gauges.linked.pet ? null : gauges.pet,
      gauges.linked.compact ? null : gauges.compact])
  return JSON.stringify([bars, targets ?? null, theme && [theme.preset, activeStyle(file, theme)],
    file === 'vitality' ? highlightKey(file, highlights) : null,
    file === 'vitality' && macros?.slots.length ? macros.slots.map(({slot, image}) => [slot, image]) : null])
}
