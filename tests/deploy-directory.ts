import assert from 'node:assert/strict'
import { gameLimit } from '../src/deploy/storage.ts'

export const cooldownPath = 'SysTextures/L2_SkillTime.utx'

// The selected file remains readable until close: FSA swaps in the staged data then.
export class Directory {
  files = new Map([[cooldownPath, new Uint8Array(8).fill(1)]])
  oversized = new Set<string>()
  folders = new Set(['SysTextures'])
  lookups = new Set<string>()
  commits: string[] = []
  onWrite?: (key: string) => void
  onCommit?: (key: string) => void
  root = this.directory('')

  private directory(prefix: string): FileSystemDirectoryHandle {
    const missing = () => { throw new DOMException('Missing', 'NotFoundError') }
    const child = (name: string) => {
      assert(!/[\\/]/.test(name) && name !== '..' && name !== '.')
      const key = prefix + name
      this.lookups.add(key)
      return key
    }
    const owner = this
    return {
      kind: 'directory',
      async getDirectoryHandle(name: string, opts?: FileSystemGetDirectoryOptions) {
        const key = child(name)
        if (owner.files.has(key)) throw new DOMException('Not a directory', 'TypeMismatchError')
        if (opts?.create) owner.folders.add(key)
        if (!owner.folders.has(key)) missing()
        return owner.directory(key + '/')
      },
      async getFileHandle(name: string, opts?: FileSystemGetFileOptions) {
        const key = child(name)
        if (owner.folders.has(key)) throw new DOMException('Not a file', 'TypeMismatchError')
        if (opts?.create && !owner.files.has(key)) owner.files.set(key, new Uint8Array())
        if (!owner.files.has(key)) missing()
        return {
          kind: 'file',
          async getFile() {
            if (!owner.files.has(key)) missing()
            if (owner.oversized.has(key)) return { name, size: gameLimit + 1 }
            return new File([owner.files.get(key)!], name)
          },
          async createWritable() {
            let data: Uint8Array<ArrayBuffer> | undefined
            return {
              async write(chunk: Uint8Array) {
                data = new Uint8Array(chunk)
                owner.onWrite?.(key)
              },
              async close() {
                assert(data)
                owner.files.set(key, data)
                owner.commits.push(key)
                owner.onCommit?.(key)
              },
              async abort() { data = undefined },
            }
          },
        }
      },
    } as unknown as FileSystemDirectoryHandle
  }
  get writes() { return this.commits.filter(k => k === cooldownPath).length }
}
