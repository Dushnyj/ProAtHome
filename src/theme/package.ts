import { openUtx, type UtxPackage, type TextureEdit } from 'utx-engine'
import { readLevel, writeLevel } from 'utx-engine/native'
import { openBars } from '../bars/index.ts'
import { filename as barsFile } from '../bars/profile.ts'
import { parseBars, type BarsSettings } from '../bars/settings.ts'
import { filename as patchFile, openVitality } from '../bars/vitality.ts'
import { openTargets } from '../targets/index.ts'
import { filename as targetsFile } from '../targets/profile.ts'
import type { TargetSettings } from '../targets/settings.ts'
import { extraProfiles } from './extra-profile.ts'
import * as chat from './chat-profile.ts'
import { failure } from '../messages.ts'
import { forFile } from './index.ts'
import { native, paint, type ThemeFile } from './materials.ts'
import { parseTheme, standardTheme, type ThemeSettings } from './settings.ts'
import { openHighlights } from '../highlight/frames.ts'
import type { HighlightSettings } from '../highlight/settings.ts'
import { openMacros } from '../macro-icons/package.ts'
import type { MacroSettings } from '../macro-icons/settings.ts'

export interface SharedEdit {
  gauges: BarsSettings | null
  targets?: TargetSettings | null
  highlights?: HighlightSettings | null
  macros?: MacroSettings
  theme: ThemeSettings | null
}
function same(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
const invalid = (path: string) => failure('Несовместимый материал: ' + path, 'Incompatible material: ' + path)

// A shared package has one base, one ownership map and one SDK build. The
// native template is used only inside selected spans. Never start from the
// last rendered version: disabling either layer must reveal the real backup.
export function openShared(file: Exclude<ThemeFile, 'olympiad'>, input: Uint8Array) {
  const pure = file === 'community' || file === 'tabs' ? extraProfiles[file] : file === 'chat' ? chat : undefined
  const name = pure?.filename ?? (file === 'bars' ? barsFile : file === 'vitality' ? patchFile : targetsFile)
  let pkg!: UtxPackage
  const take = (p: UtxPackage) => { pkg = p }
  const bars = file === 'bars' ? openBars(input, take) : undefined
  const vitality = file === 'vitality' ? openVitality(input, take) : undefined
  const targets = file === 'targets' ? openTargets(input, take) : undefined
  const gauge = bars ?? vitality
  const highlights = file === 'vitality' ? openHighlights(file, input, pkg) : undefined
  const macros = file === 'vitality' ? openMacros(pkg, input) : undefined
  if (pure) {
    pkg = openUtx(name, input)
    if (pkg.container !== 'GamekitData121' || pkg.version !== 123 || pkg.licensee !== 37) throw invalid(name)
  }
  const counts = new Map<string, number>()
  for (const texture of pkg.textures) {
    const key = texture.path.toLowerCase()
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const skin = new Map<string, Uint8Array>()
  const mips = new Map<string, Uint8Array[]>()
  const rows = forFile(file).map(m => {
    const count = counts.get(m.path.toLowerCase())
    if (!count) throw failure('Не найдена текстура: ' + m.path, 'Missing texture: ' + m.path)
    if (count !== 1) throw failure('Повторяется путь текстуры: ' + m.path, 'Duplicate texture path: ' + m.path)
    const t = pkg.texture(m.path)
    const levels = t.levels
    if (!t.editable || t.format !== m.format || levels.length !== 1 + (m.mips?.length ?? 0) || t.emptyTailLevels ||
        t.width !== m.width || t.height !== m.height) throw invalid(m.path)
    // A previous mod can leave the top level untouched and replace only the
    // smaller mips. Such a chain must still be reset before an SDK rebuild.
    let modified = false
    const chain: Uint8Array[] = []
    for (const [i, level] of levels.entries()) {
      const source = native(m, i)
      if (level.width !== Math.max(1, m.width >> i) || level.height !== Math.max(1, m.height >> i) ||
          level.length !== source.length) throw invalid(m.path)
      const raw = readLevel(name, input, level.offset, level.length)
      if (!same(raw, source)) modified = true
      if (m.mips?.length) chain.push(new Uint8Array(raw))
    }
    if (chain.length) mips.set(m.path, chain)
    if (modified) skin.set(m.path, pkg.pixels(m.path).rgba)
    return { m, levels }
  })

  function build(edit: SharedEdit) {
    const settings = edit.gauges && parseBars(edit.gauges)
    const theme = edit.theme && parseTheme(edit.theme)
    const changes: TextureEdit[] = []
    if (settings) {
      if (bars) changes.push(...bars.edits(settings))
      else if (vitality) changes.push(...vitality.edits(settings.vitality))
      else throw invalid(name)
    }
    const owners = new Set(changes.map(e => e.path.toLowerCase()))
    if (edit.highlights && !highlights) throw invalid(name)
    const overlay = edit.highlights && highlights?.layer(edit.highlights)
    if (edit.macros && !macros) throw failure('Несовместимые иконки макросов в patch.utx.',
      'Incompatible macro icons in patch.utx.')
    const portraits = edit.macros && macros?.layer(edit.macros)
    for (const path of [...(overlay?.paths ?? []), ...(portraits?.paths ?? [])]) {
      const key = path.toLowerCase()
      if (owners.has(key)) throw invalid(path)
      owners.add(key)
    }
    let clean: Uint8Array | undefined
    if (edit.targets) {
      if (!targets) throw invalid(name)
      const icons = targets.layer(edit.targets)
      if (icons.paths.length) {
        clean = new Uint8Array(input)
        icons.prepare(clean)
        for (const path of icons.paths) owners.add(path.toLowerCase())
        changes.push(...icons.changes)
      }
    }
    const reset = theme && standardTheme(theme)
    if (theme) for (const { m, levels } of rows) {
      if (!theme.groups[m.group]) continue
      const key = m.path.toLowerCase()
      if (owners.has(key)) throw invalid(m.path)
      owners.add(key)
      if (skin.has(m.path)) {
        clean ??= new Uint8Array(input)
        for (const [i, level] of levels.entries()) writeLevel(name, clean, level.offset, native(m, i))
      }
      if (!reset) changes.push({
        path: m.path, image: { width: m.width, height: m.height, rgba: paint(m, theme) },
      })
    }
    const source = clean ? openUtx(name, clean) : pkg
    const output = changes.length ? source.build(changes).bytes : clean ?? new Uint8Array(input)
    overlay?.apply(output)
    portraits?.apply(output)
    // SDK verifies changes against its input. Additionally verify the union of
    // all layers against the actual backup, including native template resets.
    const ranges = [...owners].flatMap(path => pkg.texture(path).levels).sort((a, b) => a.offset - b.offset)
    let start = 0
    for (const { offset, length } of ranges) {
      if (offset < start || !same(input.subarray(start, offset), output.subarray(start, offset))) throw invalid(name)
      start = offset + length
    }
    if (input.length !== output.length || !same(input.subarray(start), output.subarray(start))) throw invalid(name)
    if (theme && reset) for (const { m, levels } of rows) {
      if (!theme.groups[m.group]) continue
      for (const [i, level] of levels.entries()) {
        if (!same(native(m, i), readLevel(name, output, level.offset, level.length))) throw invalid(m.path)
      }
    }
    return output
  }
  return { targets, highlights, macros, mips, standard: targets?.standard ?? gauge?.standard ?? (skin.size === 0), fill: gauge?.preview(null), skin, pkg, build }
}
