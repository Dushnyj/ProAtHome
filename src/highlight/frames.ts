import { unzlibSync } from 'fflate'
import type { TextureInfo, UtxPackage } from 'utx-engine'
import { readLevel, writeLevel, decode, encodeChanges } from 'utx-engine/native'
import reference from '../../assets/highlight/stock.json' with { type: 'json' }
import { originalHash as skillHash } from '../cooldown/profile.ts'
import { originalHash as patchHash } from '../bars/vitality-render.ts'
import { failure } from '../messages.ts'
import { renderActivation } from './activation.ts'
import { animatedGoldDesigns, renderPersistent } from './persistent.ts'
import { renderSkill } from './skill.ts'
import { highlightProfile, trackFrames } from './profile.ts'
import { parseHighlights, parseTrack, styleFor, tracksFor, type HighlightSettings, type Track, type TrackSettings } from './settings.ts'

const invalid = (track: Track) => failure('Несовместимая серия подсветки: ' + highlightProfile[track].prefix,
  'Unsupported highlight series: ' + highlightProfile[track].prefix)
const same = (left: Uint8Array, right: Uint8Array) =>
  left.length === right.length && left.every((value, i) => value === right[i])

// Keep the stock bytes in the SDK's native level representation. They are
// independent of the enclosing package and never escape this module.
type Sequence = readonly Uint8Array[]
const originals = new Map<Track, Sequence>()
function original(track: Track): Sequence {
  const cached = originals.get(track)
  if (cached) return cached
  const { count, size, format } = highlightProfile[track]
  const stride = size * size * (format === 'DXT3' ? 1 : 4)
  const bytes = unzlibSync(Uint8Array.from(atob(reference[track]), c => c.charCodeAt(0)))
  if (reference.skillHash !== skillHash || reference.patchHash !== patchHash || bytes.length !== stride * count)
    throw invalid(track)
  const slices = Array.from({ length: count }, (_, i) => bytes.subarray(i * stride, (i + 1) * stride))
  originals.set(track, slices)
  return slices
}

// Preview, stale-result detection and Apply use one source of encoded data.
// An existing DXT3 edit must never donate its untouched blocks to a preset.
function encode(track: Track, entry: TrackSettings | null, only?: number): Sequence {
  const all = original(track)
  const source = only === undefined ? all : [all[only]!]
  if (!entry || entry.preset === 'standard') return source
  const style = styleFor(track, entry)
  const { size, format } = highlightProfile[track]
  const render = (i: number) => !style ? new Uint8Array(size * size * 4) :
    'inward' in style ? renderActivation(style, i) :
    track === 'silver' ? renderSkill(style, i) : renderPersistent(style, track === 'shot' ? 26 : 32, i)
  const still = !style || (track === 'gold' && !('inward' in style) && !animatedGoldDesigns.has(style.design))
    ? render(0) : undefined
  return source.map((native, i) => {
    const base = decode(format, size, size, native)
    const rgba = still ?? render(only ?? i)
    return encodeChanges(format, native, base, { ...base, rgba })
  })
}

function pixelsOf(track: Track, native: Sequence) {
  const { size, format } = highlightProfile[track]
  const stride = size * size * 4
  const rgba = new Uint8Array(native.length * stride)
  for (const [i, level] of native.entries()) rgba.set(decode(format, size, size, level).rgba, i * stride)
  return rgba
}

/** Render a preset regardless of its switch: used by thumbnail choices too. */
export function previewTrack(track: Track, entry: TrackSettings | null) {
  return pixelsOf(track, encode(track, entry && parseTrack(track, entry)))
}

/** Render and quantize just one thumbnail or slider phase on the UI thread. */
export function previewAt(track: Track, entry: TrackSettings | null, frame: number) {
  if (!Number.isInteger(frame) || frame < 0 || frame >= highlightProfile[track].count) throw invalid(track)
  return pixelsOf(track, encode(track, entry && parseTrack(track, entry), frame))
}

// Snapshot the small native payloads separately. Keeping a view for the
// installed-vs-backup comparison must not retain an entire second patch.utx.
function readTracks(file: 'cooldown' | 'vitality', source: Uint8Array, pkg: UtxPackage) {
  const owned = new Map<Track, { frames: TextureInfo[]; levels: Sequence }>()
  for (const track of tracksFor(file)) {
    const frames = trackFrames(pkg, track)
    if (!frames) continue
    const levels = frames.map(frame => {
      const { offset, length } = frame.levels[0]!
      return readLevel(pkg.filename, source, offset, length)
    })
    owned.set(track, { frames, levels })
  }
  return owned
}

/** One package can expose a subset of the four independent overlay tracks.
 * A missing or malformed sequence blocks its own write, not cooldowns, other
 * tracks or window themes. The SDK rejects overlapping object spans. */
export function openHighlights(file: 'cooldown' | 'vitality', source: Uint8Array, pkg: UtxPackage) {
  const { filename } = pkg
  const owned = readTracks(file, source, pkg)
  function pixels(track: Track) {
    const row = owned.get(track)
    if (!row) throw invalid(track)
    return pixelsOf(track, row.levels)
  }
  function matches(track: Track, entry: TrackSettings | null) {
    const row = owned.get(track)
    if (!row) return false
    const expected = encode(track, entry && parseTrack(track, entry))
    return row.levels.every((level, i) => same(level, expected[i]!))
  }
  function layer(settings: HighlightSettings) {
    const validated = parseHighlights(settings)
    const writes: { frame: TextureInfo; native: Uint8Array }[] = []
    for (const track of tracksFor(file)) {
      const entry = validated[track]
      if (!entry.enabled) continue
      const row = owned.get(track)
      if (!row) throw invalid(track)
      const expected = encode(track, entry)
      for (const [i, frame] of row.frames.entries()) {
        if (!same(row.levels[i]!, expected[i]!)) writes.push({ frame, native: expected[i]! })
      }
    }
    return {
      paths: writes.map(w => w.frame.path),
      // Called only on a fresh output buffer. This also restores original
      // DXT3 payloads byte for byte, including transparent padding.
      apply(output: Uint8Array) {
        for (const { frame, native } of writes) {
          const { offset, length } = frame.levels[0]!
          writeLevel(filename, output, offset, native)
          if (!same(native, readLevel(filename, output, offset, length))) throw failure('Ошибка записи подсветки: ' + frame.path,
            'Highlight readback mismatch: ' + frame.path)
        }
      },
    }
  }
  return Object.freeze({ available: (track: Track) => owned.has(track), pixels,
    standard: (track: Track) => matches(track, null), matches, layer })
}
export type HighlightView = ReturnType<typeof openHighlights>
