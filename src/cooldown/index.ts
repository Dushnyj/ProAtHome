import { failure } from '../messages.ts'
import { MAX_FILE_BYTES, openUtx, type TextureEdit } from 'utx-engine'
import { checkFrame, paint } from './render.ts'
import { parseSettings, type Settings } from './settings.ts'
import { filename, frameBytes, levelBytes, manifest, steps, totalFrames } from './profile.ts'
import { cleanCanvas } from './reference.ts'
import { openHighlights } from '../highlight/frames.ts'
import type { HighlightSettings } from '../highlight/settings.ts'

export { defaults, fittedSize, parseSettings, type Settings } from './settings.ts'
export { demoPreview } from './render.ts'

function snapshot(input: Uint8Array) {
  if (!(input instanceof Uint8Array) || input.length > MAX_FILE_BYTES) {
    throw failure('Неверные данные или размер L2_SkillTime.utx.', 'Invalid L2_SkillTime.utx data or size.')
  }
  return new Uint8Array(input)
}

/** Only compare the intended edit scope, in numeric order, independent of export-table order. */
export async function digestTargets(input: Uint8Array) {
  const bytes = snapshot(input)
  const data = new Uint8Array(totalFrames * levelBytes)
  for (const [i, t] of manifest(openUtx(filename, bytes)).entries()) {
    const { offset, length } = t.levels[0]!
    data.set(bytes.subarray(offset, offset + length), i * levelBytes)
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(digest, v => v.toString(16).padStart(2, '0')).join('')
}

export function openCooldown(input: Uint8Array) {
  const source = snapshot(input)
  const incoming = openUtx(filename, source)
  const infos = manifest(incoming)
  const highlights = openHighlights('cooldown', source, incoming)
  const canvas = cleanCanvas(source, incoming, infos)
  const clean = canvas.standard ? incoming : openUtx(filename, canvas.bytes)

  function edit(settings: Settings, frame: number): TextureEdit {
    const rgba = paint(settings, frame)
    return { path: infos[frame]!.path, image: { width: 32, height: 32, rgba } }
  }

  function preview(settings: Settings | null, frame: number): Uint8Array {
    checkFrame(frame)
    const path = infos[frame]!.path
    if (settings === null) return incoming.pixels(path).rgba
    const s = parseSettings(settings)
    if (canvas.native && frame >= steps && s.finish === 'original') return clean.pixels(path).rgba
    return clean.preview(edit(s, frame)).rgba
  }

  function frames(settings: Settings | null) {
    const all = new Uint8Array(totalFrames * frameBytes)
    for (let i = 0; i < totalFrames; i++) all.set(preview(settings, i), i * frameBytes)
    return all
  }

  async function build(settings: Settings | null, lighting?: HighlightSettings | null): Promise<Uint8Array> {
    const overlay = lighting && highlights.layer(lighting)
    const s = settings === null ? null : parseSettings(settings)
    // A disabled cooldown must not replace an imported progress bar or
    // ready effect just because a toggle shares L2_SkillTime.utx.
    const bytes = s === null ? source.slice() : clean.build(Array.from({
      length: canvas.native && s.finish === 'original' ? steps : totalFrames,
    }, (_, frame) => edit(s, frame))).bytes
    overlay?.apply(bytes)
    // UTX Engine verifies each encoded level against its reopened package. Also enforce our own
    // narrower allow-list, not just the SDK's reported change ranges.
    const spans = [...(s ? infos : []), ...(overlay?.paths ?? []).map(path => incoming.texture(path))]
      .map(t => t.levels[0]!).sort((a, b) => a.offset - b.offset)
    let end = 0
    function verifyGap(limit: number) {
      if (end > limit || limit > source.length || bytes.length !== source.length) {
        throw failure('Нарушена структура L2_SkillTime.utx.', 'The structure of L2_SkillTime.utx has changed.')
      }
      for (let i = end; i < limit; i++) {
        if (source[i] !== bytes[i]) throw failure(
          'Изменились данные вне выбранных кадров L2_SkillTime.utx.',
          'Data outside the selected L2_SkillTime.utx frames has changed.')
      }
    }
    for (const { offset, length } of spans) {
      verifyGap(offset)
      end = offset + length
    }
    verifyGap(source.length)
    return bytes
  }

  return Object.freeze({ standard: canvas.standard, preview, frames, highlights, build })
}
