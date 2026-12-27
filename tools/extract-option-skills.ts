// Compile only the first visible page in each OtherTab list. These are
// examples of game content, never artwork to be written by a theme.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { openUtx } from 'utx-engine'
import { resize } from 'utx-engine/transfer'
import { zlibSync } from 'fflate'

const root = process.argv[2]
if (!root) throw Error('Usage: node tools/extract-option-skills.ts <Scryde analysis root>')
function read(file: string, hash: string) {
  const b = readFileSync(file)
  if (createHash('sha256').update(b).digest('hex') !== hash) throw Error('Unexpected input: ' + file)
  return b
}
const original = join(root, 'Haste_1086_Static', 'build', 'original')
const layout = read(join(original, 'layout.bin'), '1704d6d5ee0d11416772112def1b392088a491d76674753ca196e1d343448317')
const strings = JSON.parse(read(join(original, 'labels.json'),
  '1ccd10d3f4265ef54e317b67371fc942918598e7446783d04f439e1f6640c9a3').toString('utf8'))
const packages = new Map([
  ['Icon', '66b5dd4ed6c08c8983831239151503fce6268ed9e22f0e9faf2beb92df836dfb'],
  ['ScrydeIcon', 'f48fe31a92353a7c3ab0e127ff7e810c1b33104eece256e86342d01c13761389'],
].map(([name, hash]) => {
  const file = name + '.utx'
  return [name, openUtx(file, read(join('fixtures/local/Scryde/SysTextures', file), hash!))] as const
}))

const samples = new Map<string, Uint8Array>()
const rows: { name: string; tile: number }[] = []
for (const [offset, count, label] of [[939447, 15, 3750], [958388, 15, 3789], [977788, 10, 3500], [982520, 10, 3510]] as const) {
  let pos: number = offset
  for (let i = 0; i < count; i++) {
    if (layout.toString('ascii', pos + 1, pos + 9) !== 'Texture\0') throw Error('Missing icon at ' + pos)
    const end = layout.indexOf('CheckBox\0', pos, 'ascii')
    const key = layout.toString('latin1', pos, end).match(/(?:Scryde)?Icon\.\w+\.skill\d{4}(?=\x00)/)?.[0]
    const text = label + i
    const font = layout.indexOf('Refine\0', end, 'ascii')
    if (!key || font < end || layout.readInt32LE(font + 27) !== text || strings.ru[text] !== strings.e[text])
      throw Error('Unexpected skill pair at ' + pos)
    if (!samples.has(key)) {
      const split = key.indexOf('.')
      const pkg = packages.get(key.slice(0, split))!
      const tile = resize(pkg.pixels(key.slice(split + 1)), 16, 16, 'fit', true)
      if (!('rgba' in tile)) throw Error('Expected RGBA: ' + key)
      samples.set(key, tile.rgba)
    }
    rows.push({ name: strings.e[text], tile: [...samples.keys()].indexOf(key) })
    pos = layout.indexOf('Texture\0', font, 'ascii') - 1
  }
}
const data = Buffer.from(zlibSync(Buffer.concat([...samples.values()]), { level: 9 })).toString('base64')
writeFileSync('assets/theme/option-skills.json', JSON.stringify({ rows, count: samples.size, data }) + '\n')
console.log(rows.length, 'rows,', samples.size, 'unique skill icons')
