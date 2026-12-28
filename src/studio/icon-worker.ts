import { strFromU8, unzipSync } from 'fflate'
import { makeCatalogue, type IconCatalogue } from './icon-catalogue.ts'
import { bindIconDeploy } from './icon-deploy-worker.ts'
import { bindMessageWorker } from './message-client-worker.ts'
import { folderStore } from '../skill-icons/folder.ts'
import { iconPreviewBase } from '../skill-icons/transaction.ts'
import { datFile, labels } from '../skill-icons/names.ts'

function offline(data: string): IconCatalogue {
  const zip = unzipSync(Uint8Array.from(atob(data), c => c.charCodeAt(0)))
  const {cards,triggers,lengths}: Omit<IconCatalogue,'art'> & {lengths:number[]} =
    JSON.parse(strFromU8(zip['catalogue.json']!))
  const pixels = zip['pixels.rgba']!
  let start = 0
  return { cards,triggers,art:lengths.map(n => { start += n; return pixels.subarray(start - n,start) }) }
}

// A DAT-only installation may lack a texture package. Use only a stock image
// with the same package, object path and raster size, never an ID/name match.
function completeArtwork(data:IconCatalogue,keys:string[],stock:string,missing:Set<string>) {
  const indexes = keys.flatMap((key,i)=>!data.art[i]!.length && missing.has(key.slice(3).split('.')[0]!) ? [i] : [])
  if (!indexes.length) return
  const zip = unzipSync(Uint8Array.from(atob(stock),c=>c.charCodeAt(0)),{filter:f=>f.name!=='catalogue.json'})
  const refs:string[] = JSON.parse(strFromU8(zip['references.json']!))
  const pixels = zip['pixels.rgba']!
  const byKey = new Map<string,Uint8Array>()
  let start = 0
  for (const key of refs) {
    const side = Number(key.slice(0,2))
    if (side!==32 && side!==64) throw Error('Invalid offline image size')
    const end = start + side*side*4
    byKey.set(key,pixels.subarray(start,end))
    start = end
  }
  if (start !== pixels.length) throw Error('Invalid offline artwork index')
  for (const i of indexes) data.art[i] = byKey.get(keys[i]!)?.slice() ?? data.art[i]!
}

async function live(root: FileSystemDirectoryHandle, stock:string) {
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
  if (missing.size) completeArtwork(data,keys,stock,missing)
  if (!data.cards.length || !data.art.some(a => a.length)) throw new Error('SysTextures')
  return data
}

if (self.name === 'system-messages') bindMessageWorker()
else if (self.name === 'icon-deploy') bindIconDeploy()
else {
  const worker = globalThis as unknown as { postMessage(data:unknown,transfer:ArrayBufferLike[]):void }
  globalThis.onmessage = async (e:MessageEvent<{ root?:FileSystemDirectoryHandle; stock:string }>) => {
    try {
      const data = e.data.root ? await live(e.data.root,e.data.stock) : offline(e.data.stock)
      worker.postMessage({data},[...new Set(data.art.map(a => a.buffer))])
    } catch (error) {
      worker.postMessage({error:error instanceof Error ? error.message : String(error)},[])
    }
  }
}
