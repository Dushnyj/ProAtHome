// Optional, offline rebuild. The live game and the service are never queried.
// Only non-theme artwork is included here. Window and button states must
// continue to come from the UTX materials used by Preview and Apply.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { decode } from 'fast-png'
import { zlibSync } from 'fflate'
import { openUtx } from 'utx-engine'

const reference = process.argv[2]
if (!reference) throw Error('Usage: node tools/extract-board-samples.ts <stock-board-ru.png>')
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const capture = readFileSync(reference)
if (hash(capture) !== '425babebfb4b65dea5b95382d45b4d7af53754e2cfc4e5ccca96e8177f50e991')
  throw Error('Expected the original Scryde 809 × 596 board reference')

const root = 'exports/window-themes/stock/'
type Entry = { package: string; path: string; png: string; pngSHA256: string }
const { entries }: { entries: Entry[] } = JSON.parse(readFileSync(root + 'manifest.json', 'utf8'))
const samples: Record<string, { width: number; height: number; pixels: string }> = {}

function stock(path: string, file = 'L2UI_SCRYDE.utx') {
  const entry = entries.find(e => e.package === file && e.path === path)
  if (!entry) throw Error(file + ': ' + path)
  const png = readFileSync(root + entry.png)
  if (hash(png) !== entry.pngSHA256) throw Error('Unexpected artwork: ' + path)
  return decode(png)
}

function crop(source: ReturnType<typeof decode>, width: number, height: number, x = 0, y = 0) {
  if (source.channels !== 4 || source.depth !== 8 || x + width > source.width || y + height > source.height)
    throw Error('Invalid board sample bounds')
  const rgba = new Uint8Array(width * height * 4)
  for (let row = 0; row < height; row++) {
    const offset = (x + (row + y) * source.width) * 4
    rgba.set(source.data.subarray(offset, offset + width * 4), row * width * 4)
  }
  return { width, height, rgba }
}

function add(key: string, { width, height, rgba }: { width: number; height: number; rgba: Uint8Array }) {
  samples[key] = { width, height, pixels: Buffer.from(zlibSync(rgba, { level: 9 })).toString('base64') }
}

// Two chapters are enough to exercise both arrows. The English version
// differs only in the title artwork; don't ship the same sky and terrain twice.
for (const n of [1, 2]) {
  const base = crop(stock('cb.st' + n + '_x_ru'), 592, 192)
  const en = crop(stock('cb.st' + n + '_x_en'), 592, 192)
  for (let i = 0; i < en.rgba.length; i += 4) {
    if (en.rgba[i] === base.rgba[i] && en.rgba[i + 1] === base.rgba[i + 1] && en.rgba[i + 2] === base.rgba[i + 2] &&
        en.rgba[i + 3] === base.rgba[i + 3]) en.rgba.fill(0, i, i + 4)
    else if (en.rgba[i + 3] !== 255) throw Error('Expected an opaque chapter translation')
  }
  add('chapter' + n, base)
  add('en' + n, en)
}
for (const key of ['pa', 'silver', 'pets', 'shop']) add(key, crop(stock('cb.' + key + '_logo_x1'), 138, 102))
for (const dir of ['left', 'right']) for (const suffix of ['', '_over']) {
  add(dir + suffix, crop(stock('Button.btn_ArrowDeco_' + dir + suffix, 'L2UI_CT1_CN.utx'), 16, 32))
}

const icon = openUtx('Icon.utx', readFileSync('fixtures/local/Scryde/SysTextures/Icon.utx'))
for (const [i, path] of ['upbody_i.armor_t70_u_i00', 'onepiece.armor_t71_ul_i00',
  'weapon_i.weapon_tears_of_wizard_i01', 'weapon_i.weapon_sword_of_damascus_i01'].entries()) {
  const { width, height, rgba } = icon.pixels(path)
  if (width !== 32 || height !== 32) throw Error(path)
  add('goal' + i, { width, height, rgba })
}

// This rotating promotion is not in the stock export. Retain the supplied
// RU artwork only. The live GoldButton and its caption are separate controls.
const chests = crop(decode(capture), 583, 102, 181, 448)
for (let y = 57; y < 85; y++) chests.rgba.fill(0, (y * 583 + 363) * 4, (y * 583 + 505) * 4)
add('promotion', chests)
add('promotionEn', crop(stock('cb.CB_Best_Price_7en'), 583, 102))

mkdirSync('assets/theme/board', { recursive: true })
writeFileSync('assets/theme/board/samples.json', JSON.stringify(samples) + '\n')
