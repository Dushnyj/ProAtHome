import { digest } from '../src/deploy/files.ts'
import type { IconStore } from '../src/skill-icons/transaction.ts'

export class TestIconStore implements IconStore {
  readonly files = new Map<string, Uint8Array>()
  readonly writes: string[] = []
  onWrite?: (path: string) => void
  onCommit?: (path: string) => void

  async read(path: string) {
    const bytes = this.files.get(path)
    return bytes ? new Uint8Array(bytes) : null
  }

  async replace(path: string, expected: string | null, data: Uint8Array | null) {
    this.onWrite?.(path)
    const old = await this.read(path)
    if ((old ? await digest(old) : null) !== expected) throw new Error('Concurrent change in ' + path)
    if (data) this.files.set(path,new Uint8Array(data))
    else this.files.delete(path)
    this.writes.push(path)
    this.onCommit?.(path)
  }
}
