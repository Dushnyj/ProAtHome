// Immutable example imagery only. Excluded from the write catalog in both
// directions so a stale PNG cannot silently cover a themed control.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { zlibSync } from 'fflate'
import { decode } from 'fast-png'
import { extraProfiles } from '../src/theme/extra-profile.ts'
import { describe, type ThemeFile } from '../src/theme/catalog.ts'
import { originalHash as bars } from '../src/bars/profile.ts'
import { originalHash as chat } from '../src/theme/chat-profile.ts'
import { originalHash as targets } from '../src/targets/profile.ts'
import { originalHash as vitality } from '../src/bars/vitality-render.ts'

const packages = { community: extraProfiles.community.filename, bars: 'L2UI_CT1.utx', chat: 'L2UI_CH3.utx', targets: 'L2UI.utx', vitality: 'patch.utx' }
const hashes = { community: extraProfiles.community.originalHash, bars, chat, targets, vitality }
const root = resolve('exports/window-themes/stock')
interface Row { package: string; path: string; png: string; pngSHA256: string; width: number; height: number }
const { sources, entries }: { sources: Record<string, string>; entries: Row[] } =
  JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'))
const images: Record<string, { width: number; height: number; pixels: string }> = {}
function add(file: ThemeFile & keyof typeof packages, path: string) {
  const name = packages[file]
  const entry = entries.find(e => e.package === name && e.path === path)
  if (!entry || sources[name]?.toLowerCase() !== hashes[file] || describe(file, path))
    throw Error('Not a clean, content-only sample: ' + path)
  const full = resolve(root, entry.png)
  if (!full.startsWith(root + sep)) throw Error(path)
  const png = readFileSync(full)
  if (createHash('sha256').update(png).digest('hex') !== entry.pngSHA256.toLowerCase()) throw Error('Bad PNG: ' + path)
  const image = decode(png)
  if (image.width !== entry.width || image.height !== entry.height || image.depth !== 8 || image.channels !== 4)
    throw Error('Expected native RGBA: ' + path)
  images[file + ':' + path] = { width: image.width, height: image.height,
    pixels: Buffer.from(zlibSync(new Uint8Array(image.data), { level: 9 })).toString('base64') }
}
for (const name of ['Dark', 'Divine', 'Earth', 'Fire', 'Water', 'Wind']) {
  for (const piece of ['Left', 'Center', 'Right']) add('bars', 'Gauges.Gauge_DF_Attribute_' + name + '_' + piece)
}
for (const name of ['Accompany', 'SafetyTrade']) add('bars', 'PostWnd.PostWnd_DF_Icon_' + name)
add('bars', 'Misc.MISC_DF_INNERSHADOW')
for (const name of ['SteerCtrl_Mask', 'AltitudeInfo_Shadow']) add('bars', 'FlightShipCtrlWnd.FlightShipCtrlWnd_DF_' + name)
for (const name of ['mapicon_mark', 'minimap_party', 'map_Sun', 'map_Moon']) add('chat', 'Minimap.' + name)
for (const name of ['News', 'Achieve', 'Gift', 'Ability', 'WorldExchange', 'Lock']) {
  for (const state of ['anim01', 'over', 'down']) add('vitality', 'NoticeWnd.' + name + 'Btn_' + state)
  if (name === 'Achieve') add('vitality', 'NoticeWnd.AchieveBtn_anim02')
}
for (let i = 1; i <= 6; i++) add('vitality', 'MacroWnd.MacroIcon' + i)
add('vitality', 'DetailStatusWnd.Icon_df_LifeForce_01')
add('vitality', 'DetailStatusWnd.abilityIcon_ani01')
add('vitality', 'AttendCheckWnd.RedCheckEffect')
add('targets', 'Nwindow.item_click')
for (const name of ['change_class', 'char_name', 'clan_name', 'clan_penalty', 'clan_slots', 'clan_warehouse',
  'clean_pk', 'color', 'down_lvl', 'inv_slots', 'nobless', 'reputation', 'sex_change', 'windows', 'PA', 'PA_Buff']) {
  add('community', 'CB_Icons.cb_service_' + name)
}
for (const icon of ['Adena', 'Weapon', 'EquipIcon', 'Jewelry', 'ProductIcon', 'CalculateIcon', 'Artefact',
  'EnchantIcon', 'EtcIcon']) add('vitality', 'WorldExchangeWnd.WE_WorldExchange_' + icon)
for (const name of ['WE_inventoryWnd_Icon_nomal', 'WE_IconPaper', 'WE_DailyMissionWnd_IconTime'])
  add('vitality', 'WorldExchangeWnd.' + name)
for (const option of ['adena_autoloot', 'herbs_autoloot', 'buff_animations', 'potion_animations',
  'show_country_flags', 'show_cloaks', 'show_pets', 'show_weapon_skins']) add('community', 'CB_CFG.' + option)
for (const name of ['AbilityIcon01', 'AbilityIcon02', 'AbilityIcon03', 'AbilityItemDisable'])
  add('vitality', 'AbilityWnd.' + name)
for (const part of ['ssq_bar11', 'ssq_bar21']) add('chat', 'SSQWnd.' + part)
writeFileSync('assets/theme/scene-content.json', JSON.stringify(images) + '\n')
console.log(Object.keys(images).length, 'read-only samples')
