import { writeFile } from 'node:fs/promises'
import { strToU8, zipSync } from 'fflate'
import { skillInputs } from './skill-inputs.ts'
import { makeCatalogue } from './studio/icon-catalogue.ts'
import { skillRoles } from '../src/skills/roles.ts'

// Optional offline catalogue: only the player-facing thumbnails and rank metadata.
// Neither the studio build nor opening the HTML needs a local copy of the client.
const input = skillInputs()
const files = await input.load(['skillgrp.dat','skillname-e.dat','skillname-ru.dat'],'Scryde')
const { data:{ cards,triggers,art },keys } = await makeCatalogue(files,names => input.load(names,'SysTextures'))
const missing = cards.filter(c => c.card === null && !c.categories.includes('PASSIVE') &&
  !skillRoles.some(k => c.categories.includes(k)))
if (missing.length) throw new Error('Review skill roles before packing: ' + missing.map(c => c.id).join(', '))
await input.verify()
const pixels = new Uint8Array(art.reduce((n,a) => n + a.length,0))
let start = 0
for (const part of art) { pixels.set(part,start); start += part.length }
const data = zipSync({
  'catalogue.json':strToU8(JSON.stringify({cards,triggers,lengths:art.map(a => a.length)})),
  'references.json':strToU8(JSON.stringify(keys.filter((_,i)=>art[i]!.length))),
  'pixels.rgba':pixels,
},{mtime:new Date(2000,0,1)})
await writeFile('assets/skills/catalogue.bin',data)
console.log(cards.length,'cards,',art.length,'references,',data.length,'bytes')
