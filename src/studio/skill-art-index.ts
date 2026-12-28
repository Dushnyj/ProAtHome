import { strFromU8, unzipSync } from 'fflate'
import type { ArtLocation, IconCatalogue } from './icon-catalogue.ts'

function archive(encoded:string, metadata:boolean) {
  return unzipSync(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),{
    filter:f=>f.name!==(metadata ? 'references.json' : 'catalogue.json')
  })
}

export function offline(encoded:string):IconCatalogue {
  const zip = archive(encoded,true)
  const {cards,triggers,lengths}: Pick<IconCatalogue,'cards'|'triggers'> & {lengths:number[]} =
    JSON.parse(strFromU8(zip['catalogue.json']!))
  const index = zip['sheets.json']
  if (index) {
    const locations:(ArtLocation|null)[] = JSON.parse(strFromU8(index))
    if (locations.length!==lengths.length) throw Error('Invalid skill artwork index')
    const pendingArt = new Map<number,ArtLocation>()
    const empty = new Uint8Array()
    const art = lengths.map((n,i)=>{
      const location = locations[i]
      if ((location?.[2] ?? 0)!==n) throw Error('Invalid skill artwork size')
      if (location) pendingArt.set(i,location)
      return empty
    })
    return { cards,triggers,art,pendingArt }
  }
  const pixels = zip['pixels.rgba']!
  let start = 0
  return { cards,triggers,art:lengths.map(n=>{ start+=n; return pixels.subarray(start-n,start) }) }
}

// A DAT-only installation may lack a texture package. Use only a stock image
// with the same package, object path and raster size, never an ID/name match.
export function completeArtwork(data:IconCatalogue,keys:string[],stock:string,missing:Set<string>) {
  const indexes = keys.flatMap((key,i)=>!data.art[i]!.length && missing.has(key.slice(3).split('.')[0]!) ? [i] : [])
  if (!indexes.length) return
  const zip = archive(stock,false)
  const refs:string[] = JSON.parse(strFromU8(zip['references.json']!))
  const index = zip['sheets.json']
  // references.json is dense: it omits every unavailable original.
  const locations:ArtLocation[] | undefined = index && JSON.parse(strFromU8(index)).filter(Boolean)
  const pixels = zip['pixels.rgba']
  const byKey = new Map<string,number>()
  let start = 0
  const originals = refs.map((key,i)=>{
    const side = Number(key.slice(0,2))
    if (side!==32 && side!==64) throw Error('Invalid offline image size')
    const size = side*side*4
    const location:ArtLocation = locations?.[i] ?? [0,start,size]
    if (location[2]!==size) throw Error('Invalid offline artwork index')
    byKey.set(key,i)
    start += size
    return location
  })
  if (locations ? locations.length!==refs.length : pixels?.length!==start)
    throw Error('Invalid offline artwork index')
  for (const i of indexes) {
    const index = byKey.get(keys[i]!)
    if (index===undefined) continue
    const location = originals[index]!
    if (locations) (data.pendingArt ??= new Map()).set(i,location)
    else data.art[i] = pixels!.slice(location[1],location[1]+location[2])
  }
}
