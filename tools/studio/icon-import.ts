import { failure } from '../../src/messages.ts'
import { fitIcon } from '../../src/targets/fit.ts'

const invalid = () => failure('Выберите статичную иконку PNG, JPEG или WebP.', 'Choose a still PNG, JPEG or WebP icon.')
function checkSize(w: number, h: number) {
  if (!w || !h) throw invalid()
  if (w > 4096 || h > 4096 || w * h > 8 * 1024 * 1024) throw failure(
    'Иконка слишком большая. Максимум 4096 px на сторону и 8 Мп.',
    'The icon is too large. Maximum 4096 px per side and 8 megapixels.')
}

// Bound the raster before asking the browser to allocate it. Do not rely on
// the supplied MIME type or extension, and never invoke an SVG/HTML renderer.
function inspect(data: ArrayBuffer) {
  const view = new DataView(data)
  const n = data.byteLength
  if (n < 12) throw invalid()
  const u8 = (p: number) => view.getUint8(p)
  const u16 = (p: number) => view.getUint16(p)
  const u32 = (p: number) => view.getUint32(p)
  if (u32(0) === 0x89504e47 && u32(4) === 0x0d0a1a0a && n >= 33 && u32(8) === 13 && u32(12) === 0x49484452) {
    checkSize(u32(16), u32(20))
    for (let p = 33; p + 12 <= n; p += u32(p) + 12) {
      if (u32(p + 4) === 0x6163544c) throw invalid() // acTL
      if (u32(p + 4) === 0x49444154) return 'image/png' // IDAT
    }
  } else if (u16(0) === 0xffd8) {
    let p = 2
    while (p + 4 <= n && u8(p) === 0xff) {
      while (p < n && u8(p) === 0xff) p++
      if (p + 3 > n) break
      const tag = u8(p++)
      const length = u16(p)
      if (length < 2 || p + length > n || tag === 0xda || tag === 0xd9) break
      if (tag >= 0xc0 && tag <= 0xc2 && length >= 8) { // baseline, extended and progressive SOF
        checkSize(u16(p + 5), u16(p + 3))
        return 'image/jpeg'
      }
      p += length
    }
  } else if (u32(0) === 0x52494646 && u32(8) === 0x57454250) { // RIFF WebP
    for (let p = 12; p + 8 <= n;) {
      const tag = u32(p), size = view.getUint32(p + 4, true)
      p += 8
      if (p + size > n) break
      if (tag === 0x56503858 && size === 10) { // VP8X canvas
        if (u8(p) & 2) throw invalid()
        const side = (i: number) => 1 + view.getUint16(i, true) + 65536 * u8(i + 2)
        checkSize(side(p + 4), side(p + 7))
      } else if (tag === 0x56503820 && size >= 10) { // VP8
        checkSize(view.getUint16(p + 6, true) & 0x3fff, view.getUint16(p + 8, true) & 0x3fff)
        return 'image/webp'
      } else if (tag === 0x5650384c && size >= 5) { // VP8L
        const packed = view.getUint32(p + 1, true)
        checkSize((packed & 0x3fff) + 1, ((packed >> 14) & 0x3fff) + 1)
        return 'image/webp'
      }
      p += size + (size & 1)
    }
  }
  throw invalid()
}

export async function importIcon(file: File): Promise<string> {
  const pixels = await readIconPixels(file)
  return btoa(String.fromCharCode(...fitIcon(pixels.data, pixels.width, pixels.height)))
}

export async function readIconPixels(file: File): Promise<ImageData> {
  if (file.size > 8 * 1024 * 1024) throw failure('Выберите иконку до 8 МиБ.', 'Choose an icon up to 8 MiB.')
  const data = await file.arrayBuffer().catch(() => {
    throw failure('Не удалось прочитать файл иконки.', 'Could not read the icon file.')
  })
  const type = inspect(data)
  const bitmap = await createImageBitmap(new Blob([data], { type })).catch(() => { throw invalid() })
  const canvas = new OffscreenCanvas(1, 1)
  try {
    const { width, height } = bitmap
    checkSize(width, height)
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw failure('Не удалось открыть изображение.', 'Could not open the image.')
    context.drawImage(bitmap, 0, 0)
    return context.getImageData(0, 0, width, height)
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 0
  }
}
