import assert from 'node:assert/strict'
import { createWorkspace } from 'datelier/sdk'
import { openUtx } from 'utx-engine'
import { readLevel } from 'utx-engine/native'
import { armorPieces } from '../src/macro-icons/armor.ts'
import { macroSize, macroBytes } from '../src/macro-icons/profile.ts'
import { skillInputs } from './skill-inputs.ts'

// Offline verification/extraction only. The studio never reads these four
// files to populate its presets, including when no client is connected.
export async function collectArmorArt() {
  const inputs = skillInputs()
  const files = await inputs.load(['itemname-e.dat','itemname-ru.dat'],'Scryde')
  const tables = createWorkspace(Array.from(files, ([path,bytes]) => ({path,bytes})))
  for (const path of files.keys()) {
    const items = (await tables.open(path)).select()
    const byId = new Map(items.map(item => [item.id,item]))
    for (const {id,family} of armorPieces) {
      const item = byId.get(id)
      const label = path + ': ' + family.name + ' #' + id
      // Some chest records list only the other required pieces.
      assert(item && Array.isArray(item.set_ids) && item.set_ids.length, label)
      assert.equal(item.add_name,'',label)
      assert(!/\{pvp\}|noble|common item|of fortune|masterwork|sealed/i.test(String(item.name)),label)
    }
  }
  const icons:Record<string,string> = {}
  for (const pack of new Set(armorPieces.map(p => p.pack))) {
    const bytes = (await inputs.load([pack],'SysTextures')).get(pack)!
    const pkg = openUtx(pack,bytes)
    for (const piece of armorPieces.filter(p => p.pack === pack)) {
      const texture = pkg.textures.find(t => t.path.toLowerCase() === piece.path.toLowerCase())
      assert(texture,pack + ': ' + piece.path)
      const level = texture.levels[0]!
      assert.deepEqual([texture.format,level.width,level.height,level.length],
        ['DXT1',macroSize,macroSize,macroBytes],piece.path)
      const native = readLevel(pack,bytes,level.offset,level.length)
      icons[piece.path] = Buffer.from(native).toString('base64')
    }
  }
  await inputs.verify()
  return icons
}
