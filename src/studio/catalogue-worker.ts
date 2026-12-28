import { completeArtwork, offline } from './skill-art-index.ts'
import { folderStore } from '../skill-icons/folder.ts'
import { iconPreviewBase } from '../skill-icons/transaction.ts'
import { datFile, labels } from '../skill-icons/names.ts'

async function live(root: FileSystemDirectoryHandle) {
  const { makeCatalogue } = await import('./icon-catalogue.ts')
  async function load(dir:string, names:string[], optional:boolean) {
    const result = new Map<string,Uint8Array>()
    const folder = await root.getDirectoryHandle(dir).catch(e=>{
      if (optional && e instanceof DOMException && e.name==='NotFoundError') return undefined
      throw e
    })
    if (!folder) return result
    for (const name of names) {
      try {
        const file = await (await folder.getFileHandle(name)).getFile()
        if (!file.size || file.size > 192 * 1024 * 1024) throw new Error(name)
        result.set(name,new Uint8Array(await file.arrayBuffer()))
      } catch (e) {
        if (!optional || !(e instanceof DOMException) || e.name !== 'NotFoundError') throw e
      }
    }
    return result
  }
  const dat = await load('Scryde',[datFile,...labels],false)
  const missing = new Set<string>()
  const {data,keys} = await makeCatalogue(dat,async names => {
    const files = await load('SysTextures',names,true)
    for (const name of names) if (!files.has(name)) missing.add(name.slice(0,-4).toLowerCase())
    return files
  },await iconPreviewBase(folderStore(root)))
  // Never cover up an unresolved/ambiguous path in a package that is present.
  if (missing.size) completeArtwork(data,keys,(await import('./icon-stock.ts')).stock,missing)
  if (!data.cards.length || (!data.pendingArt?.size && !data.art.some(a => a.length))) throw new Error('SysTextures')
  return data
}

export function bindCatalogue() {
  const worker = globalThis as unknown as { postMessage(data:unknown,transfer:ArrayBufferLike[]):void }
  globalThis.onmessage = async (e:MessageEvent<{ root?:FileSystemDirectoryHandle }>) => {
    try {
      const data = e.data.root ? await live(e.data.root) : offline((await import('./icon-stock.ts')).stock)
      worker.postMessage({data},[...new Set(data.art.map(a => a.buffer))])
    } catch (error) {
      worker.postMessage({error:error instanceof Error ? error.message : String(error)},[])
    }
  }
}
