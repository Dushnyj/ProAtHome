import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openUtx, type UtxPackage } from 'utx-engine'
import { decode } from 'fast-png'
import { readLevel } from 'utx-engine/native'
import { filename, originalHash } from '../../src/bars/vitality-render.ts'
import { barsDefaults } from '../../src/bars/settings.ts'
import { highlightDefaults } from '../../src/highlight/settings.ts'
import { macroTextures, macroCount } from '../../src/macro-icons/profile.ts'
import { armorPieces, badgeGrades } from '../../src/macro-icons/armor.ts'
import { collectArmorArt } from '../../tools/macro-armor-source.ts'
import { collectProfessionArt } from '../../tools/macro-profession-source.ts'
import professions from '../../assets/macros/professions.json' with {type:'json'}
import art from '../../assets/macros/armor.json' with {type:'json'}
import { armorIcons, macroNative, macroPreview, macroStock, professionIcons } from '../../src/macro-icons/render.ts'
import { parseMacros } from '../../src/macro-icons/settings.ts'
import { openShared } from '../../src/theme/package.ts'
import { themeDefaults } from '../../src/theme/settings.ts'

const stock = 'fixtures/local/Scryde-stock/SysTextures/' + filename
const installed = 'fixtures/local/Scryde/SysTextures/' + filename
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const off = { theme: null, gauges: null }
const prefix = 'MacroWnd.MacroIcon'
function intact(pkg: UtxPackage, input: Uint8Array, output: Uint8Array, slots: number[]) {
  const spans = slots.map(s => pkg.texture(prefix + s).levels[0]!).sort((a, b) => a.offset - b.offset)
  let end = 0
  for (const { offset, length } of spans) {
    assert(offset >= end)
    assert.equal(Buffer.compare(input.subarray(end, offset), output.subarray(end, offset)), 0)
    end = offset + length
  }
  assert.equal(input.length, output.length)
  assert.equal(Buffer.compare(input.subarray(end), output.subarray(end)), 0)
}

// Use nonuniform blocks, edge alpha, hidden RGB and a unique colour per slot.
function custom(slot: number) {
  return Uint8Array.from({ length: 4096 }, (_, i) =>
    [2 * slot, (i >> 2) % 32 * 8, (i >> 7) * 8, [0, 127, 128, 255][(i >> 2) % 4]!]![i % 4]!)
}
const replace = (slot: number) => ({ slot, image: Buffer.from(custom(slot)).toString('base64') })
const reset = (slot: number) => ({ slot, image: null })
const numbers = Array.from({ length: macroCount }, (_, i) => i + 1)

test('armour grade images match every original ItemGrade texture pixel for pixel', async () => {
  const file = 'L2UI_CT1.utx'
  const ui = openUtx(file,await readFile('fixtures/local/Scryde-stock/SysTextures/' + file))
  const prefix = 'Icon.Icon_DF_ItemGrade_'
  assert.equal(ui.textures.filter(t=>t.path.startsWith(prefix)).length,badgeGrades.length)
  for (const grade of badgeGrades) {
    const suffix = grade === 'S84' || grade === 'S80' ? grade.slice(1) : grade
    const native = ui.pixels(prefix + suffix)
    const png = decode(await readFile('assets/macros/grades/' + grade + '.png'))
    assert.deepEqual([png.width,png.height,png.channels],[16,16,4])
    assert.deepEqual(Buffer.from(png.data),Buffer.from(native.rgba),grade)
  }
})

test('all 38 class macros: original packages, preset pixels and saved DXT1 blocks agree', async () => {
  const {classes,blocks} = await collectProfessionArt()
  assert.deepEqual(professions,{classes,blocks})
  assert.equal(professionIcons.size,38)
  assert.equal(classes['132'], classes['133'])
  const entries = [...professionIcons]
  const slots = entries.map(([,rgba],i) => ({ slot:53+i, image:Buffer.from(rgba).toString('base64') }))
  const input = await readFile(stock)
  const base = openShared('vitality',input)
  const output = base.build({...off,macros:parseMacros({slots})})
  intact(base.pkg,input,output,slots.map(s=>s.slot))
  const result = openUtx(filename,output)
  for (const [i,[key,rgba]] of entries.entries()) {
    const path = prefix + slots[i]!.slot
    const level = result.texture(path).levels[0]!
    const data = readLevel(filename,output,level.offset,level.length)
    assert.equal(Buffer.from(data).toString('base64'),blocks[classes[key]!],key)
    assert.deepEqual(result.pixels(path).rgba,rgba,key)
  }
  assert.equal(digest(input),originalHash)
})

test('armour presets: both item tables, native icon packages and all 69 slots in patch.utx agree', async () => {
  const native = await collectArmorArt()
  assert.deepEqual(art,native)
  const input = await readFile(stock)
  const base = openShared('vitality',input)
  const slots = armorPieces.map(({path},i) => ({
    slot:i+1,image:Buffer.from(armorIcons.get(path)!).toString('base64'),
  }))
  const output = base.build({...off,macros:parseMacros({slots})})
  intact(base.pkg,input,output,slots.map(s=>s.slot))
  const result = openShared('vitality',output)
  for (const [i,piece] of armorPieces.entries()) {
    const level = result.pkg.texture(prefix + (i+1)).levels[0]!
    const data = readLevel(filename,output,level.offset,level.length)
    assert.equal(Buffer.from(data).toString('base64'),native[piece.path],piece.family.name)
  }
  assert.equal(digest(input),originalHash)
})

test('patch.utx: every one of the 114 BC1 images previews exactly, rebuilds independently and restores native bytes', async () => {
  const input = await readFile(stock)
  assert.equal(digest(input), originalHash)
  const base = openShared('vitality', input)
  const icons = macroTextures(base.pkg)!
  assert.equal(icons.length, 114)
  assert(base.macros && base.macros.standard.every(Boolean))
  const all = parseMacros({ slots: numbers.map(replace) })
  const restore = parseMacros({ slots: numbers.map(reset) })
  assert(base.macros.matches(restore) && !base.macros.matches(all))
  const output = base.build({ ...off, macros: all })
  intact(base.pkg, input, output, numbers)
  const edited = openShared('vitality', output)
  assert(edited.macros && edited.macros.matches(all))
  assert(!edited.macros.standard.some(Boolean))
  for (const [i, t] of icons.entries()) {
    const level = t.levels[0]!
    const slot = i + 1
    assert.equal(t.path, prefix + slot)
    assert.deepEqual(macroNative(slot, null), readLevel(filename, input, level.offset, level.length))
    assert.deepEqual(base.pkg.pixels(t.path).rgba, macroStock[i])
    assert.deepEqual(edited.pkg.pixels(t.path).rgba, macroPreview(custom(slot)))
  }
  assert.equal(edited.macros.layer(all).paths.length, 0)
  assert.equal(Buffer.compare(input, edited.build({ ...off, macros: restore })), 0)
  assert.throws(() => base.build({ ...off, macros: { slots: [replace(1), reset(115)] } }))
  assert.equal(digest(input), originalHash)
  assert.equal(digest(await readFile(stock)), originalHash)
})

test('patch.utx: foreign artwork, shared layers, partial reset and incompatible profiles have independent ownership', async () => {
  const input = await readFile(installed)
  const hash = digest(input)
  const base = openShared('vitality', input)
  assert(base.macros)
  assert.deepEqual(base.macros.pixels, numbers.map(s => base.pkg.pixels(prefix + s).rgba))
  const slots = [1, 10, 114]
  const macros = parseMacros({ slots: slots.map(replace) })
  const alone = base.build({ ...off, macros })
  intact(base.pkg, input, alone, slots)
  const shared = {
    gauges: { ...barsDefaults, vitality: { ...barsDefaults.vitality, color: '#34CB75' } },
    theme: { ...themeDefaults, preset: 'moon' as const },
    highlights: { ...highlightDefaults, shot: { enabled: true, preset: 'comet' as const, styles: {} },
      flash: { enabled: true, preset: 'ring' as const, styles: {} } },
  }
  const plain = base.build(shared)
  const both = base.build({ ...shared, macros })
  intact(base.pkg, plain, both, slots)
  assert.equal(Buffer.compare(both, openShared('vitality', alone).build(shared)), 0)
  const state = openShared('vitality', both)
  assert(state.macros?.matches(macros))
  const partial = { slots: [reset(10)] }
  const next = state.build({ ...off, macros: partial })
  intact(state.pkg, both, next, [10])
  const after = openShared('vitality', next)
  assert(after.macros && after.macros.matches({ slots: [replace(1), reset(10), replace(114)] }))
  assert(!after.macros.matches(macros))
  assert.deepEqual(after.macros.pixels[9], macroStock[9])
  assert.deepEqual(after.highlights!.pixels('shot'), state.highlights!.pixels('shot'))
  assert.equal(Buffer.compare(plain, base.build(shared)), 0, 'removing the macro layer returns to the real base')
  assert.equal(Buffer.compare(input, base.build(off)), 0)
  // Reject ambiguous slots and malformed formats instead of accepting a prefix.
  const icons = macroTextures(base.pkg)!
  const first = icons[0]!
  for (const patch of [{ path: prefix + '10' }, { format: 'DXT3' as const }, { editable: false }, { emptyTailLevels: 1 }]) {
    assert.equal(macroTextures({ ...base.pkg, textures: [{ ...first, ...patch }, ...icons.slice(1)] }), undefined)
  }
  assert.equal(digest(input), hash)
  assert.equal(digest(await readFile(installed)), hash)
})
