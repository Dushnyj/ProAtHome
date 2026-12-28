import { readFile } from 'node:fs/promises'
import { deflateSync } from 'node:zlib'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { Plugin } from 'esbuild'
import type { ArtLocation, IconCatalogue } from '../src/studio/icon-catalogue.ts'
import { hudEffects } from '../src/studio/trigger-hud-model.ts'

// Group by browsing order, not by ID or archive order. In particular, the
// default buff rail must not force a fetch of every school of magic.
function sheetOrder({cards,triggers,lengths}: Pick<IconCatalogue,'cards'|'triggers'> & {lengths:number[]}) {
  const keys = new Set<number>()
  const skills = cards.filter(c=>c.card===null && !c.categories.includes('PASSIVE'))
  const buffs = triggers.filter(c=>c.category==='buff')
  const rail = hudEffects(triggers,[],{context:cards}).stock
  for (const {rank} of rail.flat()) keys.add(rank.icon)
  // Pack shared first-screen tiles with the rail so the buff grid can
  // skip pages that contain only ordinary attacks.
  const first = skills.slice(0,120)
  const common = new Set(buffs.slice(0,120).map(c=>c.ranks[0]?.icon))
  for (const list of [first.filter(c=>common.has(c.ranks[0]?.icon)),first,buffs,skills,triggers,cards]) {
    for (const card of list) if (card.ranks[0]) keys.add(card.ranks[0].icon)
  }
  for (const index of lengths.keys()) keys.add(index)
  return keys
}

export function splitSkillArt(archive:Uint8Array) {
  const source = unzipSync(archive)
  const json = source['catalogue.json']!, refs = source['references.json']!, rgba = source['pixels.rgba']!
  const catalogue: Pick<IconCatalogue,'cards'|'triggers'> & {lengths:number[]} = JSON.parse(strFromU8(json))
  const paths:string[] = JSON.parse(strFromU8(refs))
  let end = 0, path = 0
  const images = catalogue.lengths.map(length=>{
    if (length) {
      const prefix = length===4096 ? '32:' : length===16384 ? '64:' : undefined
      if (!prefix || !paths[path++]?.startsWith(prefix)) throw Error('Invalid skill artwork reference')
    }
    end += length
    return rgba.subarray(end-length,end)
  })
  if (end!==rgba.length || path!==paths.length) throw Error('Invalid skill artwork index')

  const locations = images.map(():ArtLocation|null=>null)
  const sheets:string[] = []
  let parts:Uint8Array[] = [], size=0
  function flush() {
    if (!size) return
    sheets.push(deflateSync(Buffer.concat(parts,size),{level:9}).toString('base64'))
    parts = []
    size = 0
  }
  for (const key of sheetOrder(catalogue)) {
    const bytes = images[key]
    if (!bytes) throw Error('Unknown skill artwork index: '+key)
    if (!bytes.length) continue
    if (size+bytes.length>256*1024) flush()
    locations[key] = [sheets.length,size,bytes.length]
    parts.push(bytes)
    size += bytes.length
  }
  flush()
  const stock = zipSync({'catalogue.json':json,'references.json':refs,'sheets.json':strToU8(JSON.stringify(locations))},
    {level:9,mtime:new Date(2020,0,1)})
  return { stock:Buffer.from(stock).toString('base64'), sheets }
}

// The catalogue worker sends just the index, then terminates. The UI loads
// individual immutable chunks using the same CSP and cache as the app code.
export function skillArtPlugin():Plugin {
  return {name:'skill-art',setup(build) {
    const parts = readFile('assets/skills/catalogue.bin').then(splitSkillArt)
    build.onLoad({filter:/[\\/]src[\\/]studio[\\/]icon-stock\.ts$/},async()=>{
      const {stock} = await parts
      return {contents:'export const stock='+JSON.stringify(stock)}
    })
    build.onLoad({filter:/[\\/]src[\\/]studio[\\/]skill-art-source\.ts$/},async()=>{
      const {sheets} = await parts
      const loaders = sheets.map((_,i)=>'()=>import("skill-art:'+i+'")')
      return {contents:'export const skillArtSheets=['+loaders.join(',')+']'}
    })
    build.onResolve({filter:/^skill-art:/},args=>({path:args.path.slice('skill-art:'.length),namespace:'skill-art'}))
    build.onLoad({filter:/.*/,namespace:'skill-art'},async args=>{
      const {sheets} = await parts
      return {contents:'export default '+JSON.stringify(sheets[Number(args.path)])}
    })
  }}
}
