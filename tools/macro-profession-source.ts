import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { openUtx } from 'utx-engine'
import { resize } from 'utx-engine/transfer'
import { encodePixels, readLevel } from 'utx-engine/native'
import { macroBytes, macroSize } from '../src/macro-icons/profile.ts'
import { professionGraph } from '../src/skills/professions.ts'
import { skillInputs } from './skill-inputs.ts'

// Visual counterparts of the class portraits, not a skill ownership table.
// The ranking atlas has only 24 useful pixels per side. Take the complete
// drawing from the 32px item/skill package rather than scaling the atlas up.
const artwork: Record<string, number> = {
  88:345, 89:361, 90:438, 91:439, 92:771, 93:445, 94:1339, 95:1337, 96:1406, 97:1335, 98:1356,
  99:787, 100:349, 101:446, 102:772, 103:1340, 104:1407, 105:1355,
  106:789, 107:367, 108:447, 109:773, 110:1341, 111:1408, 112:1357,
  113:536, 114:346, 115:1414, 116:1366, 117:348, 118:778,
  131:793, 132:791, 133:791, 134:1470, 136:1476,
}

// The seasonal green vortex is not the purple skill icon. Its original
// RGBA portrait occupies the top-left 38×38 of a padded 64×64 export.
function roseBlocks(bytes: Uint8Array, path: string) {
  const { width, height, rgba } = openUtx('patch.utx', bytes).pixels(path)
  assert.deepEqual([width, height], [64, 64])
  const side = 38
  const crop = new Uint8Array(side * side * 4)
  for (let y = 0; y < height; y++) {
    const row = rgba.subarray(y * width * 4, (y + 1) * width * 4)
    if (y < side) crop.set(row.subarray(0,side * 4), y * side * 4)
    for (let x = y < side ? side : 0; x < width; x++) assert.equal(row[x * 4 + 3], 0)
  }
  const scaled = resize({ width: side, height: side, rgba: crop }, macroSize, macroSize, 'stretch', true)
  assert('rgba' in scaled)
  return Buffer.from(encodePixels('DXT1',scaled)).toString('base64')
}

export async function collectProfessionArt() {
  const inputs = skillInputs()
  const classes: Record<string,string> = {}
  const blocks: Record<string,string> = {}
  const load = async (pack: string) => (await inputs.load([pack], 'SysTextures')).get(pack)!
  async function copyNative(pack: string, paths: string[]) {
    const bytes = await load(pack)
    const pkg = openUtx(pack,bytes)
    for (const path of new Set(paths)) {
      const texture = pkg.texture(path)
      const level = texture.levels[0]!
      assert.deepEqual([texture.format,level.width,level.height,level.length],
        ['DXT1',macroSize,macroSize,macroBytes],path)
      blocks[path] = Buffer.from(readLevel(pack,bytes,level.offset,level.length)).toString('base64')
    }
  }

  for (const [key,skill] of Object.entries(artwork)) classes[key] = 'skill_i.skill' + String(skill).padStart(4,'0')
  await copyNative('Icon.utx', Object.values(classes))
  classes['tectonic-ranger'] = 'new_skill.skill93894'
  await copyNative('ScrydeIcon.utx', [classes['tectonic-ranger']])
  classes['wild-rose'] = 'TargetStatusWnd.TargetIcon_Class120'
  blocks[classes['wild-rose']] = roseBlocks(await load('patch.utx'), classes['wild-rose'])

  const jobs = professionGraph('scryde-x-2027').all.filter(p => p.tier === 3)
  assert.deepEqual(new Set(Object.keys(classes)), new Set(jobs.map(p => p.key)))
  await inputs.verify()
  return {classes,blocks}
}

if (import.meta.main) {
  const art = await collectProfessionArt()
  await writeFile('assets/macros/professions.json',JSON.stringify(art,null,2) + '\n')
}
