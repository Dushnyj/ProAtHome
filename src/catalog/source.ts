import { MAX_FILE_BYTES } from 'utx-engine'
import { fold } from './links.ts'

/** One immutable client snapshot. read() must only read this file, not look up other resources. */
export interface Source {
  path: string
  size: number
  sha256?: string
  read(): Uint8Array | Promise<Uint8Array>
}

export interface BuildOptions {
  signal?: AbortSignal
  progress?: (done: number, total: number, path: string) => void
}

export function prepare(sources: readonly Source[]) {
  if (!sources.length) throw new Error('В выбранном наборе нет DAT или UTX.')
  const paths = new Set<string>()
  const inputs = sources.map(source => {
    const path = source.path.replaceAll('\\', '/')
    if (!/\.(dat|utx)$/i.test(path) || path.length > 4096 ||
        /[\0-\x1f<>:"|?*\x7f]/.test(path) || path.split('/').some(s => !s || s.length > 255 || /[ .]$/.test(s))) {
      throw new Error('Недопустимый относительный путь: ' + path)
    }
    const key = fold(path)
    if (paths.has(key)) throw new Error('Два файла с одним путём: ' + path)
    paths.add(key)
    const { size, sha256 } = source
    if (!Number.isSafeInteger(size) || size < 0 || (sha256 !== undefined && !/^[a-f0-9]{64}$/i.test(sha256))) {
      throw new Error('Некорректный манифест: ' + path)
    }
    return { key, path, size, expected: sha256?.toLowerCase(), read: source.read.bind(source) }
  })
  return inputs.sort((a, b) => a.key < b.key ? -1 : a.key === b.key ? 0 : 1)
}

export async function readSnapshot(input: ReturnType<typeof prepare>[number]) {
  if (input.size > MAX_FILE_BYTES) throw new Error('Размер файла превышает предел одного входного ресурса (192 МиБ).')
  const original = await input.read()
  if (!(original instanceof Uint8Array) || original.length !== input.size) {
    throw new Error('Размер изменился с момента выбора файла.')
  }
  // Snapshot before the first asynchronous digest: Uint8Array can be a view or a Node Buffer.
  const bytes = new Uint8Array(original)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const sha256 = Array.from(hash, n => n.toString(16).padStart(2, '0')).join('')
  if (input.expected && input.expected !== sha256) throw new Error('Контрольная сумма не совпадает с манифестом.')
  return { bytes, sha256 }
}
