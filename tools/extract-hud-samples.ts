// Offline inputs only. No window skins, controls, names or chat text in these samples.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { decode } from 'fast-png'
import { zlibSync } from 'fflate'
import { openUtx } from 'utx-engine'

const input = readFileSync('fixtures/local/Scryde-captures/hud.png')
if (createHash('sha256').update(input).digest('hex') !==
    'af4f637fba564cf1f3f0e050a87ec111e6be0f3c56682978d4a57d9b7e535191') throw Error('Unexpected HUD reference')
const screen = decode(input)
const load = (name: string, dir = 'Scryde') => openUtx(name, readFileSync('fixtures/local/' + dir + '/SysTextures/' + name))
const base = load('Icon.utx'), server = load('ScrydeIcon.utx')
const patch = load('patch.utx', 'Scryde-stock')

function pack(width: number, height: number, bytes: Uint8Array) {
  if (bytes.length !== width * height * 4) throw Error('Unexpected HUD sample size')
  return { width, height, pixels: Buffer.from(zlibSync(bytes, { level: 9 })).toString('base64') }
}
function sprite(pkg: typeof base, path: string) {
  const { width, height, rgba } = pkg.pixels(path)
  return pack(width, height, rgba)
}
// The client scales passive effects to 25px. Preserve that sampling and
// the five category boundaries; no part of the 15px drag rail is sampled.
const rows = [12, 2, 5, 1, 1]
const effects = rows.map((count, row) => {
  const bytes = new Uint8Array(count * 25 * 25 * 4)
  for (let i = 0; i < count; i++) for (let y = 0; y < 25; y++) {
    const start = ((31 + row * 26 + y) * screen.width + 223 + i * 26) * 4
    bytes.set(screen.data.subarray(start, start + 100), (y * count + i) * 100)
  }
  return pack(count * 25, 25, bytes)
})
const skill = (id: number) => sprite(base, 'skill_i.skill' + id)
const special = (id: string) => sprite(server, id)
const items = {
  silver: sprite(base, 'etc_i.etc_magic_coin_silver_i02'),
  portrait: sprite(patch, 'TargetStatusWnd.TargetIcon_Class13'),
  flag: sprite(patch, 'TargetStatusWnd.FlagIcon130'),
  staff: sprite(base, 'weapon_i.weapon_tears_of_wizard_i01'),
  ...Object.fromEntries([1013, 1016, 1018, 1028, 1035, 1177, 1201, 1218, 1255, 1392, 1395, 1398, 1401,
    1402, 1430, 1539].map(n => [n, skill(n)])),
  transform: special('achievement.transform'), target: special('new_action.action001'),
  assist: special('new_action.action011'), follow: special('new_action.action012'),
  spirit: special('Skill.skill92608'), lock: special('new_skill.skill93644'),
  pet: special('new_armor_other.agathion_oinky_i00'), portal: special('Skill.skill92874'),
  light: special('Skill.skill92789'), fire: special('new_skill.skill93088'),
  flame: special('new_skill.skill93562'), fury: special('Skill.skill92635'),
}
writeFileSync('assets/theme/hud-samples.json', JSON.stringify({ effects, items }) + '\n')
