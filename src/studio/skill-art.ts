import { unzlibSync } from 'fflate'
import type { IconCatalogue } from './icon-catalogue.ts'
import { skillArtSheets } from './skill-art-source.ts'

const loading = new WeakMap<IconCatalogue,Map<number,Promise<void>>>()

/** Keep missing and not-yet-loaded images distinct, including in batch validation. */
export function artLength(data:IconCatalogue,key:number) {
  return data.pendingArt?.get(key)?.[2] ?? data.art[key]?.length
}

async function loadSheet(data:IconCatalogue,sheet:number,loaders:typeof skillArtSheets) {
  const load = loaders[sheet]
  if (!load) throw Error('Unknown skill artwork sheet')
  const {default:encoded} = await load()
  const pixels = unzlibSync(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)))
  const pending = data.pendingArt!
  const entries = [...pending].filter(([,location])=>location[0]===sheet)
  for (const [,[,offset,size]] of entries) {
    if (offset<0 || offset+size>pixels.length) throw Error('Invalid skill artwork sheet')
  }
  for (const [index,[,offset,size]] of entries) {
    data.art[index] = pixels.subarray(offset,offset+size)
    pending.delete(index)
  }
}

/** Resolve every referenced image before a synchronous edit or paint.
 * Portable builds, local UTX and cached images always take the same sync path.
 * Concurrent consumers share work within a catalogue, never across game roots. */
export function hydrateArt(data:IconCatalogue,keys:Iterable<number>,loaders=skillArtSheets):Promise<void>|undefined {
  const pending = data.pendingArt
  if (!pending?.size) return
  const sheets = new Set<number>()
  for (const key of keys) {
    const location = pending.get(key)
    if (location) sheets.add(location[0])
  }
  if (!sheets.size) return
  const cache = loading.get(data) ?? new Map<number,Promise<void>>()
  loading.set(data,cache)
  const requests = [...sheets].map(sheet=>{
    let request = cache.get(sheet)
    if (!request) {
      request = loadSheet(data,sheet,loaders).finally(()=>cache.delete(sheet))
      cache.set(sheet,request)
    }
    return request
  })
  return requests.length===1 ? requests[0] : Promise.all(requests).then(()=>{})
}
