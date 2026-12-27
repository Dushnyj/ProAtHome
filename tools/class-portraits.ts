import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { encode } from 'fast-png'
import { openUtx } from 'utx-engine'
import { readLevel } from 'utx-engine/native'
import { macroBytes, macroSize } from '../src/macro-icons/profile.ts'
import { decodeMacro, professionIcons } from '../src/macro-icons/render.ts'
import { professionGraph } from '../src/skills/professions.ts'
import { skillInputs } from './skill-inputs.ts'

// Visual equivalents of the ranking portraits, not skill ownership. Use class
// keys, not positions in the tree (Inspector/Judicator have two paths). Some
// races share artwork, e.g. the starting fighter and the dagger branches.
const artwork: Readonly<Record<string,number|string>> = {
  0:3, 1:255, 2:261, 3:452, 4:153, 5:406, 6:283, 7:258, 8:409, 9:313, 10:1177, 11:1220,
  12:1230, 13:1263, 14:1331, 15:1011, 16:1218, 17:1045,
  18:3, 19:153, 20:316, 21:268, 22:258, 23:321, 24:413, 25:1177, 26:1175, 27:1235,
  28:1332, 29:1011, 30:1397,
  31:3, 32:153, 33:279, 34:275, 35:258, 36:321, 37:414, 38:1177, 39:1178, 40:1239,
  41:1333, 42:1011, 43:1059,
  44:3, 45:255, 46:176, 47:29, 48:284, 49:1090, 50:1107, 51:1305, 52:1229,
  53:3, 54:100, 55:254, 56:100, 57:172,
  123:468, 124:468, 125:483, 126:622, 127:494, 128:506, 129:1436, 130:522, 135:1478,
  'armor-breaker':'new_skill.skill93890', 'elven-druid':'new_skill.skill93851', 'earth-keeper':'new_skill.skill93852',
}
const classes = professionGraph('scryde-x-2027').all
const snapshot = 'assets/skills/portraits.json'
export function classPortraitSource(key:string) {
  const id = artwork[key]
  if (id === undefined) return
  return typeof id === 'number'
    ? {pack:'Icon.utx',path:'skill_i.skill' + String(id).padStart(4,'0')}
    : {pack:'ScrydeIcon.utx',path:id}
}

// Fixture-only preparation. Share the final tier with the macro gallery,
// never scale the 24px ranking frame or recompress its colours.
export async function collectClassPortraits() {
  const inputs = skillInputs()
  const blocks: Record<string,string> = {}
  for (const pack of ['Icon.utx','ScrydeIcon.utx']) {
    const bytes = (await inputs.load([pack],'SysTextures')).get(pack)!
    const pkg = openUtx(pack,bytes)
    for (const key of Object.keys(artwork)) {
      const {pack:file,path} = classPortraitSource(key)!
      if (file !== pack || Object.hasOwn(blocks,path)) continue
      const texture = pkg.texture(path)
      const level = texture.levels[0]!
      assert.deepEqual([texture.format,level.width,level.height,level.length],
        ['DXT1',macroSize,macroSize,macroBytes],path)
      blocks[path] = Buffer.from(readLevel(pack,bytes,level.offset,level.length)).toString('base64')
    }
  }
  await inputs.verify()
  return blocks
}

// The standalone build needs no fixture directory. Decode the native textures
// once at build time and ship lossless PNGs, not an additional runtime atlas.
export async function classPortraits() {
  const blocks: Record<string,string> = JSON.parse(await readFile(snapshot,'utf8'))
  assert.deepEqual(new Set(Object.keys(artwork)),new Set(classes.filter(p => p.tier !== 3).map(p => p.key)))
  assert.deepEqual(new Set(Object.keys(blocks)),new Set(Object.keys(artwork).map(k => classPortraitSource(k)!.path)))
  const urls: Record<string,string> = {}
  for (const {key,tier} of classes) {
    const rgba = tier === 3 ? professionIcons.get(key) :
      decodeMacro(Buffer.from(blocks[classPortraitSource(key)!.path]!,'base64'))
    assert(rgba && rgba.length === macroSize * macroSize * 4,key)
    const png = encode({width:macroSize,height:macroSize,data:rgba,channels:4,depth:8})
    urls[key] = 'data:image/png;base64,' + Buffer.from(png).toString('base64')
  }
  return urls
}

if (import.meta.main) {
  const blocks = await collectClassPortraits()
  await writeFile(snapshot,JSON.stringify(blocks,null,2) + '\n')
}
