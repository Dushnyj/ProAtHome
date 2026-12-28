import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rmdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { strFromU8, unzipSync } from 'fflate'
import type { IconCatalogue } from '../src/studio/icon-catalogue.ts'
import { completeArtwork, offline } from '../src/studio/skill-art-index.ts'
import { artLength, hydrateArt } from '../src/studio/skill-art.ts'
import { hudEffects } from '../src/studio/trigger-hud-model.ts'
import { skillArtPlugin } from '../tools/skill-art.ts'

test('Pages fetches only requested skill sheets; every 32/64 px RGBA sample matches the portable archive', async t=>{
  await mkdir('test-results',{recursive:true})
  const outdir = await mkdtemp('test-results/skill-art-')
  t.after(async()=>{
    for (const name of await readdir(outdir)) await unlink(join(outdir,name))
    await rmdir(outdir)
  })
  const {metafile} = await build({
    entryPoints:['src/studio/icon-stock.ts','src/studio/skill-art-source.ts'],
    bundle:true,format:'esm',splitting:true,metafile:true,outdir,plugins:[skillArtPlugin()],
  })
  const load = (name:string)=>import(pathToFileURL(join(outdir,name+'.js')).href)
  const {stock}: typeof import('../src/studio/icon-stock.ts') = await load('icon-stock')
  const {skillArtSheets}: typeof import('../src/studio/skill-art-source.ts') = await load('skill-art-source')
  const archive = await readFile('assets/skills/catalogue.bin')
  const portable = offline(archive.toString('base64'))
  const web = offline(stock)
  const sizes = Object.values(metafile.outputs).map(file=>file.bytes)
  assert.ok(Math.max(...sizes)<archive.length/5)
  assert.deepEqual(web.cards,portable.cards)
  assert.deepEqual(web.triggers,portable.triggers)
  assert.ok(web.art.every(image=>!image.length))
  assert.deepEqual(web.art.map((_,i)=>artLength(web,i)),portable.art.map(image=>image.length))
  const calls = new Set<number>()
  const loaders = skillArtSheets.map((load,i)=>()=>{
    assert.ok(!calls.has(i),'same catalogue requested a sheet twice')
    calls.add(i)
    return load()
  })
  const skillKeys = web.cards.filter(c=>c.card===null && !c.categories.includes('PASSIVE'))
    .slice(0,100).map(c=>c.ranks[0]!.icon)
  const rail = hudEffects(web.triggers,[],{context:web.cards}).stock.flat().map(s=>s.rank.icon)
  const buffKeys = web.triggers.filter(c=>c.category==='buff').slice(0,100).map(c=>c.ranks[0]!.icon)
  await Promise.all([hydrateArt(web,rail,loaders),hydrateArt(web,skillKeys,loaders),hydrateArt(web,buffKeys,loaders)])
  assert.ok(calls.size<=4,'the initial skill grid and trigger HUD should not fan out across the atlas')
  assert.ok(web.pendingArt!.size>0)
  assert.equal(hydrateArt(web,skillKeys,loaders),undefined)
  await hydrateArt(web,web.art.keys(),loaders)
  assert.equal(calls.size,loaders.length)
  assert.equal(web.pendingArt!.size,0)
  assert.equal(web.art.length,portable.art.length)
  for (const [i,image] of web.art.entries()) assert.deepEqual(image,portable.art[i],'RGBA mismatch at '+i)

  // A partial game folder may have a different index or missing packages.
  const refs:string[] = JSON.parse(strFromU8(unzipSync(archive)['references.json']!))
  const keys = [refs.at(-1)!,refs[20]!,refs[0]!,'32:absent.unrelated','32:present.unresolved']
  const missing = new Set(keys.slice(0,4).map(k=>k.slice(3).split('.')[0]!))
  function partial(stock:string) {
    const data:IconCatalogue = {cards:[],triggers:[],art:keys.map(()=>new Uint8Array())}
    data.art[1] = Uint8Array.of(42)
    completeArtwork(data,keys,stock,missing)
    return data
  }
  const folder = partial(stock)
  assert.equal(folder.pendingArt?.size,2)
  await hydrateArt(folder,folder.art.keys(),skillArtSheets)
  assert.deepEqual(folder.art,partial(archive.toString('base64')).art)
  assert.equal(folder.art[1]![0],42)
  assert.ok(!folder.art[3]!.length && !folder.art[4]!.length)
})

test('incomplete skill sheets stay pending and cannot supply partially hydrated artwork', async()=>{
  const data:IconCatalogue = {cards:[],triggers:[],art:[new Uint8Array(),new Uint8Array()],
    pendingArt:new Map([[0,[0,0,4096]],[1,[0,4096,4096]]])}
  const bad = async()=>({default:'eJwDAAAAAAE='})
  await assert.rejects(hydrateArt(data,[0],[bad])!,/Invalid skill artwork sheet/)
  assert.equal(data.pendingArt?.size,2)
  assert.ok(data.art.every(image=>!image.length))
  await assert.rejects(hydrateArt(data,[1],[async()=>{ throw Error('repeated request') }])!,/repeated request/)
})
