import type { openCooldown, Settings } from '../cooldown/index.ts'
import { frameBytes, totalFrames } from '../cooldown/profile.ts'
import { frameBytes as tileBytes } from '../targets/profile.ts'
import { choices, states, targetDefaults, type TargetSettings } from '../targets/settings.ts'
import type { HighlightFrames, Request, Reply } from './protocol.ts'
import type { HighlightFile } from '../theme/plan.ts'
import type { HighlightView } from '../highlight/frames.ts'
import { studioTracksFor } from '../highlight/settings.ts'
import { errorText, failure } from '../messages.ts'
import { UtxError } from 'utx-engine'
import type { openOlympiad } from '../theme/olympiad.ts'
import type { openShared } from '../theme/package.ts'
import type { ThemeFile } from '../theme/materials.ts'
import { readBarSkin } from './bar-skin.ts'

type Source = ReturnType<typeof openCooldown>
let source: Source | undefined
type Shared = ReturnType<typeof openShared>
type Opened = Shared | Awaited<ReturnType<typeof openOlympiad>>
const packages = new Map<ThemeFile, Opened>()
const currentHighlights = new Map<HighlightFile, HighlightView>()
let currentMacros: Shared['macros']
function highlightView(file: HighlightFile, base?: HighlightView, installed?: HighlightView) {
  const views: HighlightFrames = new Map()
  currentHighlights.delete(file)
  if (!base) return views
  const current = installed ?? base
  currentHighlights.set(file, current)
  for (const track of studioTracksFor(file)) {
    if (!base.available(track) || !current.available(track)) continue
    const pixels = base.pixels(track)
    const live = current === base ? pixels : current.pixels(track)
    views.set(track, {
      base: pixels, standard: base.standard(track),
      // Another owner of the UTX (e.g. cooldown) may be the only difference.
      current: live === pixels || live.every((v, i) => v === pixels[i]) ? pixels : live,
    })
  }
  return views
}
// Only retain the four marker maps and their native mip chains between
// requests. The large effects package itself belongs to the deployment.
async function markerView(bytes: Uint8Array) {
  const { openMarker } = await import('../marker/index.ts')
  const { standard, pixels, native } = openMarker(bytes)
  return { standard, pixels, native }
}
let markerBase: Awaited<ReturnType<typeof markerView>> | undefined
let markerCurrent: Uint8Array | undefined
async function openPackage(file: ThemeFile, bytes: Uint8Array): Promise<Opened> {
  const ready = import('../theme/references.ts').then(ref => ref.ensureThemePacks(file))
  if (file === 'olympiad') {
    const [module] = await Promise.all([import('../theme/olympiad.ts'), ready])
    return module.openOlympiad(bytes)
  }
  const [module] = await Promise.all([import('../theme/package.ts'), ready])
  return module.openShared(file, bytes)
}
const barView = (source: Opened | undefined) => source?.fill && 'container' in source.pkg ?
  { fill: source.fill, skin: readBarSkin(source.pkg) } : undefined
let epoch = 0
function reply(message: Reply, buf?: Uint8Array) {
  self.postMessage(message, { transfer: buf ? [buf.buffer] : [] })
}
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0))

// Stream in playback order, starting at the playhead. The first 12 frames
// cover 100 ms even at 3 s per cycle. Debounce only the rest, never playback.
async function paint(request: Extract<Request, { kind: 'paint' }>, token: number) {
  const { demoPreview } = await import('../cooldown/render.ts')
  if (epoch !== token) return
  const { settings, frame, seq } = request
  const get = (s: Settings | null, i: number) => source ? source.preview(s, i) : demoPreview(s, i)
  if (request.needBase) {
    const raw = new Uint8Array(totalFrames * frameBytes)
    for (let i = 0; i < totalFrames; i++) raw.set(get(null, i), frameBytes * i)
    reply({ kind: 'base', seq, bytes: raw }, raw)
  }
  if (!settings) return
  let sent = 0
  while (sent < totalFrames && epoch === token) {
    const first = sent === 0
    const count = Math.min(first ? 12 : 32, totalFrames - sent)
    const bytes = new Uint8Array(count * frameBytes)
    for (let i = 0; i < count; i++) {
      bytes.set(get(settings, (frame + sent + i) % totalFrames), i * frameBytes)
    }
    reply({ kind: 'chunk', seq, bytes }, bytes)
    sent += count
    if (first) await new Promise(resolve => setTimeout(resolve, 45))
    else if (sent < totalFrames) await tick()
  }
}

async function indicators(pkg: Shared['targets'], settings: TargetSettings | null) {
  const { demoTarget } = await import('../targets/index.ts')
  const bytes = new Uint8Array(tileBytes * states.length)
  for (const [i, state] of states.entries()) {
    bytes.set(pkg ? pkg.preview(settings, state) : demoTarget(settings, state), tileBytes * i)
  }
  return bytes
}

async function run(msg: Exclude<Request, { kind: 'paint' }>) {
  const { seq } = msg
  if (msg.kind === 'open-marker') {
    if (msg.reuseBase && !markerBase) throw failure('Сначала откройте файл.', 'Open the package first.')
    markerCurrent = undefined
    if (!msg.reuseBase) markerBase = msg.bytes && await markerView(msg.bytes)
    const current = msg.current && await markerView(msg.current)
    markerCurrent = current?.native ?? markerBase?.native
    reply({ kind: 'marker', seq, standard: markerBase?.standard ?? true, base: markerBase?.pixels, installed: current?.pixels })
  } else if (msg.kind === 'preview-marker') {
    const { demoMarker, prepareMarker } = await import('../marker/index.ts')
    await prepareMarker(msg.settings)
    // Transferring a cached image would detach the renderer's own buffer.
    const bytes = demoMarker(msg.settings).slice()
    reply({ kind: 'marker-image', seq, bytes }, bytes)
  } else if (msg.kind === 'match-marker') {
    const { matchesMarker, prepareMarker } = await import('../marker/index.ts')
    if (markerCurrent) await prepareMarker(msg.settings)
    reply({ kind: 'marker-match', seq, matches: !!markerCurrent && matchesMarker(markerCurrent, msg.settings) })
  } else if (msg.kind === 'build-marker') {
    const { openMarker, prepareMarker } = await import('../marker/index.ts')
    await prepareMarker(msg.settings)
    const bytes = openMarker(msg.bytes).build(msg.settings)
    reply({ kind: 'built', seq, bytes }, bytes)
  } else if (msg.kind === 'preview-highlights') {
    const { previewTrack } = await import('../highlight/frames.ts')
    const bytes = previewTrack(msg.track, msg.entry)
    reply({ kind: 'highlight-frames', seq, bytes }, bytes)
  } else if (msg.kind === 'match-highlights') {
    const view = currentHighlights.get(msg.file)
    const matches = !!view && studioTracksFor(msg.file).every(track =>
      !msg.settings[track].enabled || view.matches(track, msg.settings[track]))
    reply({ kind: 'highlight-match', seq, matches })
  } else if (msg.kind === 'match-macros') {
    reply({ kind: 'macro-match', seq, matches: currentMacros?.matches(msg.settings) ?? false })
  } else if (msg.kind === 'open-shared') {
    packages.delete(msg.file)
    if (msg.file === 'vitality') currentMacros = undefined
    const installed = msg.current && await openPackage(msg.file, msg.current)
    const base = msg.bytes && await openPackage(msg.file, msg.bytes)
    if (base) packages.set(msg.file, base)
    const skin = base && { base: base.skin, current: installed?.skin ?? base.skin, currentMips: installed?.mips ?? base.mips }
    const meta = { seq, standard: base?.standard ?? true, skin }
    if (msg.file === 'targets') {
      const current = installed && await indicators(installed.targets, null)
      reply({ kind: 'targets', ...meta, installed: current }, current)
    } else if (msg.file !== 'bars' && msg.file !== 'vitality') {
      reply({ kind: 'theme', ...meta })
    } else if (msg.file === 'vitality') {
      const highlights = highlightView('vitality',
        base && 'highlights' in base ? base.highlights : undefined,
        installed && 'highlights' in installed ? installed.highlights : undefined)
      const original = base && 'macros' in base ? base.macros : undefined
      currentMacros = installed && 'macros' in installed ? installed.macros : original
      const macros = original && currentMacros && {
        base: original.pixels, installed: currentMacros.pixels, standard: original.standard,
      }
      reply({ kind: 'vitality', ...meta, base: base?.fill, installed: installed?.fill,
        highlights, macros, offline: !base && !installed })
    } else reply({ kind: 'shared', ...meta, base: barView(base), installed: barView(installed) })
  } else if (msg.kind === 'build-shared') {
    const pkg = packages.get(msg.file)
    if (!pkg) throw failure('Сначала откройте файл.', 'Open the package first.')
    const bytes = pkg.build(msg.settings)
    reply({ kind: 'built', seq, bytes }, bytes)
  } else if (msg.kind === 'import-icon') {
    const { importIcon } = await import('./icon-import.ts')
    reply({ kind: 'icon', seq, custom: await importIcon(msg.file) })
  } else if (msg.kind === 'preview-targets') {
    const bytes = await indicators(packages.get('targets')?.targets, msg.settings)
    reply({ kind: 'indicators', seq, bytes }, bytes)
  } else if (msg.kind === 'preview-symbols') {
    const { demoTarget } = await import('../targets/index.ts')
    const targets = packages.get('targets')?.targets
    const { state, indicator } = msg
    const bytes = new Uint8Array(tileBytes * choices.length)
    for (const [i, symbol] of choices.entries()) {
      if (symbol === 'custom' && !indicator.custom) continue
      const settings = { ...targetDefaults, [state]: { ...indicator, symbol, visible: true } }
      bytes.set(targets ? targets.preview(settings, state) : demoTarget(settings, state), tileBytes * i)
    }
    reply({ kind: 'indicators', seq, bytes }, bytes)
  } else if (msg.kind === 'open') {
    source = undefined
    let base = msg.bytes
    let current: Source | undefined
    if (base || msg.current) {
      const { openCooldown } = await import('../cooldown/index.ts')
      if (base && msg.current) base = (await import('./skill-base.ts')).skillBase(base, msg.current)
      if (base) source = openCooldown(base)
      if (msg.current) current = openCooldown(msg.current)
    }
    const installed = current?.frames(null)
    const highlights = highlightView('cooldown', source?.highlights, current?.highlights)
    reply({ kind: 'ready', seq, standard: source?.standard ?? true, installed, highlights, retained: base !== msg.bytes }, installed)
  } else if (msg.kind === 'still') {
    const { demoPreview } = await import('../cooldown/render.ts')
    const bytes = source ? source.preview(msg.settings, msg.frame) : demoPreview(msg.settings, msg.frame)
    reply({ kind: 'one', seq, frame: msg.frame, bytes }, bytes)
  } else {
    if (!source) throw failure('Подключите файл перезарядки.', 'Open the cooldown file first.')
    const bytes = await source.build(msg.settings, msg.highlights)
    reply({ kind: 'built', seq, bytes }, bytes)
  }
}
const utxErrors: Record<UtxError['code'], string> = {
  bounds: 'Неверный размер файла или его раздела.',
  container: 'Неподдерживаемый контейнер UTX.',
  encoding: 'Не удалось прочитать данные UTX.',
  profile: 'Формат пакета не поддерживается.',
  directory: 'Не удалось прочитать таблицы пакета.',
  texture: 'Не удалось прочитать текстуру.',
  edit: 'Не удалось изменить текстуру.',
  verify: 'Результат сборки UTX не прошёл проверку.',
}
// A cold module import must not let a later read overtake a package change.
// Paint streams are cancellable and must never hold up the next request.
let pending = Promise.resolve()
self.onmessage = ({ data }: MessageEvent<Request>) => {
  const token = data.kind === 'open' || data.kind === 'paint' ? ++epoch : epoch
  const fail = (e: unknown) => {
    const ru = e instanceof UtxError ? utxErrors[e.code] + (e.offset === undefined ? '' : ' Смещение: ' + e.offset) : errorText(e, 'ru')
    reply({ kind: 'error', seq: data.seq, ru, en: errorText(e, 'en') })
  }
  pending = pending.then(async () => {
    if (data.kind !== 'paint') await run(data)
    else if (epoch === token) void paint(data, token).catch(fail)
  }).catch(fail)
}
