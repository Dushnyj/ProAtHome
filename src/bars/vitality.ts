import { openUtx, type UtxPackage } from 'utx-engine'
import { failure } from '../messages.ts'
import { demoVitality, filename, fileSize, vitalityTiles } from './vitality-render.ts'
import type { Bar } from './settings.ts'

export { filename, fileSize, originalHash, stockVitalityColor, demoVitality } from './vitality-render.ts'

export function openVitality(input: Uint8Array, onOpen?: (pkg: UtxPackage) => void) {
  if (!(input instanceof Uint8Array) || input.length !== fileSize) {
    throw failure('Неверный размер patch.utx.', 'Invalid file size for patch.utx.')
  }
  const pkg = openUtx(filename, input)
  if (pkg.container !== 'GamekitData121' || pkg.version !== 123 || pkg.licensee !== 37) {
    throw failure('Несовместимый формат patch.utx.', 'Incompatible patch.utx format.')
  }

  const paths = new Map<string, number>()
  for (const t of pkg.textures) {
    const key = t.path.toLowerCase()
    paths.set(key, (paths.get(key) ?? 0) + 1)
  }

  const installed = demoVitality(null)
  const writableTiles = vitalityTiles.filter(t => t.writable)
  let standard = true
  for (const { path, side, offset, writable } of vitalityTiles) {
    const t = paths.get(path.toLowerCase()) === 1 && pkg.texture(path)
    if (!t || (writable && !t.editable) || t.width !== side || t.height !== side || t.format !== 'RGBA8' ||
        t.levels.length !== 1 || t.levels[0]!.length !== side * side * 4 || t.emptyTailLevels) {
      throw failure('Несовместимая текстура виталити: ' + path, 'Incompatible vitality texture: ' + path)
    }
    const pixels = pkg.pixels(path).rgba
    if (writable && pixels.some((byte, i) => installed[offset + i] !== byte)) standard = false
    installed.set(pixels, offset)
  }

  onOpen?.(pkg)

  function preview(settings: Bar | null) {
    return demoVitality(settings, installed)
  }

  function edits(settings: Bar) {
    if (settings === null) throw failure('Не заданы настройки виталити.', 'Missing vitality settings.')
    const frame = preview(settings)
    return writableTiles.map(({ path, side, offset }) => ({
      path, image: { width: side, height: side, rgba: frame.subarray(offset, offset + side * side * 4) },
    }))
  }

  async function build(settings: Bar) {
    return pkg.build(edits(settings)).bytes
  }

  return Object.freeze({ standard, preview, edits, build })
}
