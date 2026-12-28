import { openUtx, type UtxPackage } from 'utx-engine'
import { failure } from '../messages.ts'
import { filename, readBars, strips } from './profile.ts'
import { demoBars } from './render.ts'
import type { BarsSettings } from './settings.ts'

export { demoBars } from './render.ts'

export function openBars(input: Uint8Array, onOpen?: (pkg: UtxPackage) => void) {
  if (!(input instanceof Uint8Array)) {
    throw failure('Не удалось прочитать L2UI_CT1.utx.', 'Could not read L2UI_CT1.utx.')
  }
  // The SDK owns a private snapshot. Retain only the 36 decoded tiles for
  // instant comparison; the rest of the package stays in the SDK.
  const pkg = openUtx(filename, input)
  const installed = readBars(pkg)
  const standard = demoBars(null).every((v, i) => v === installed[i])
  onOpen?.(pkg)

  function preview(settings: BarsSettings | null) {
    return settings === null ? installed.slice() : demoBars(settings)
  }

  function edits(settings: BarsSettings) {
    if (settings === null) throw failure('Не заданы настройки полосок.', 'Missing gauge settings.')
    const frame = demoBars(settings)
    return strips.map(({ path, width, height, offset, length }) => ({
      path, image: { width, height, rgba: frame.subarray(offset, offset + length) },
    }))
  }

  async function build(settings: BarsSettings) {
    // RGBA8 is lossless. The SDK reparses the result and verifies encoded
    // ranges and the global byte difference count before returning it.
    return pkg.build(edits(settings)).bytes
  }

  return Object.freeze({ standard, preview, edits, build })
}
