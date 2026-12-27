import type { UtxPackage } from 'utx-engine'
import { readLevel, writeLevel } from 'utx-engine/native'
import { failure } from '../messages.ts'
import { macroTextures } from './profile.ts'
import { decodeMacro, macroNative } from './render.ts'
import { parseMacros, type MacroSettings } from './settings.ts'

const same = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((value, i) => value === b[i])

/** Snapshot only the native BC1 payloads. In particular, keeping a comparison
 * against the live client must not keep another 44 MiB package in the worker.
 * A missing or malformed slot table disables this layer only. */
export function openMacros(pkg: UtxPackage, source: Uint8Array) {
  const icons = macroTextures(pkg)
  if (!icons) return
  const { filename } = pkg
  const frames = icons.map(({ path, levels }) => {
    const { offset, length } = levels[0]!
    return { path, offset, length, data: readLevel(filename, source, offset, length) }
  })
  const standard = frames.map(({ data }, i) => same(data, macroNative(i + 1, null)))
  const pixels = frames.map(({ data }) => decodeMacro(data))
  const matches = (settings: MacroSettings) => parseMacros(settings).slots.every(({ slot, image }) =>
    image === null ? standard[slot - 1] : same(frames[slot - 1]!.data, macroNative(slot, image)))

  function layer(settings: MacroSettings) {
    const writes = parseMacros(settings).slots.flatMap(({ slot, image }) => {
      const frame = frames[slot - 1]!
      const bytes = macroNative(slot, image)
      return same(frame.data, bytes) ? [] : [{ frame, bytes }]
    })
    return {
      paths: writes.map(w => w.frame.path),
      apply(output: Uint8Array) {
        for (const { frame, bytes } of writes) {
          writeLevel(filename, output, frame.offset, bytes)
          if (!same(bytes, readLevel(filename, output, frame.offset, frame.length)))
            throw failure('Ошибка записи иконки макроса: ' + frame.path, 'Macro icon readback mismatch: ' + frame.path)
        }
      },
    }
  }
  return { standard, pixels, matches, layer }
}
