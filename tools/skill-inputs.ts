import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import { samples } from './local.ts'

/** Fixture-only reader. No path is taken from a DAT field or from the installed game. */
export function skillInputs() {
  const files = samples()
  const opened = new Map<string, string>()
  async function load(names: readonly string[], dir: 'Scryde' | 'SysTextures') {
    const bytes = new Map<string, Uint8Array>()
    for (const name of names) {
      const file = files.find(f => f.path.toLowerCase() === (dir + '/' + name).toLowerCase())
      if (!file) throw new Error('Missing fixture: ' + name)
      const content = await file.read()
      const hash = createHash('sha256').update(content).digest('hex')
      if (hash !== file.sha256 || content.byteLength !== file.size) throw new Error('Changed fixture: ' + file.path)
      opened.set(file.path, hash)
      bytes.set(basename(file.path), content)
    }
    return bytes
  }
  async function verify() {
    for (const f of files) if (opened.has(f.path)) {
      const hash = createHash('sha256').update(await f.read()).digest('hex')
      if (hash !== opened.get(f.path)) throw new Error('Input changed during audit: ' + f.path)
    }
    return Object.fromEntries(opened)
  }
  return { load, verify }
}
