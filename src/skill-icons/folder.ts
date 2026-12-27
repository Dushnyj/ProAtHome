import { MAX_FILE_BYTES } from 'utx-engine'
import { replace as writeFile } from '../deploy/files.ts'
import { datFile, labels, talentFile } from './names.ts'
import { hash, paths, type IconStore } from './transaction.ts'

const inputs = new Set<string>([...Object.values(paths), ...labels.map(name => 'Scryde/' + name)])
const writable = new Set<string>(Object.values(paths))
const isBackup = (path: string) => /^_ProAtHome\/skill-icons\/[0-9a-f]{64}\.bin$/.test(path)

/** All names belong to the application. An imported set cannot provide a
 * filename. Only metadata directories may be created. */
export function folderStore(root: FileSystemDirectoryHandle): IconStore {
  async function location(path: string, create: boolean) {
    if (!inputs.has(path) && !isBackup(path)) throw new Error('Unsupported icon path')
    const parts = path.split('/')
    const name = parts.pop()!
    let dir = root
    for (const part of parts) dir = await dir.getDirectoryHandle(part,{create:create && path.startsWith('_ProAtHome/')})
    return { dir,name }
  }
  async function read(path: string) {
    try {
      const {dir,name} = await location(path,false)
      const file = await (await dir.getFileHandle(name)).getFile()
      if (file.size > (path === paths.log ? 4096 : MAX_FILE_BYTES)) throw new Error('File too large: ' + path)
      if (!file.size && isBackup(path)) return null
      return new Uint8Array(await file.arrayBuffer())
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return null
      throw error
    }
  }
  async function replace(path: string, expected: string | null, bytes: Uint8Array | null) {
    if (!writable.has(path) && !isBackup(path)) throw new Error('Read-only icon input')
    if (expected === null && (path === 'Scryde/' + datFile || path === 'SysTextures/' + talentFile))
      throw new Error('Missing client file')
    if (await hash(await read(path)) !== expected) throw new Error('Stale file: ' + path)
    const {dir,name} = await location(path,expected === null)
    if (!bytes) {
      if (path !== paths.pack || !expected) throw new Error('Cannot remove this file')
      await dir.removeEntry(name)
      return
    }
    const handle = await dir.getFileHandle(name,{create:expected === null})
    await writeFile(handle,new Uint8Array(bytes),async () => {
      const current = await read(path)
      if (expected === null ? current?.length : await hash(current) !== expected)
        throw new Error('File changed during write: ' + path)
    })
  }
  return { read,replace }
}
