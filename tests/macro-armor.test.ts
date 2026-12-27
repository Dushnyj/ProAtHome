import assert from 'node:assert/strict'
import test from 'node:test'
import { armorFamilies, armorPieces } from '../src/macro-icons/armor.ts'
import { armorIcons, macroNative, macroPreview } from '../src/macro-icons/render.ts'
import art from '../assets/macros/armor.json' with {type:'json'}

test('macro armour: one base chest per weight, no rare, PvP, Noble or shoulder series', () => {
  const families = new Set(armorFamilies.map(f => f.name))
  assert.equal(families.size,36)
  assert.equal(armorFamilies.length,families.size)
  assert.equal(armorPieces.length,69)
  assert.equal(new Set(armorPieces.map(p => p.id)).size,69)
  const groups = (name:string) => armorPieces.filter(p=>p.family.name === name)
  assert.deepEqual(groups('Vesper').map(p=>[p.type,p.id]),
    [['heavy',13432],['light',13433],['robe',13434]])
  assert.deepEqual(groups('Dynasty').map(p=>p.id),[9416,9425,9432])
  assert.deepEqual(groups('Honour').map(p=>p.id),[17352,17315,17320])
  assert.deepEqual(groups('Mithril').map(p=>p.type),['heavy','robe'])
  assert.deepEqual(groups('Imperial Crusader').map(p=>p.type),['heavy'])
  for (const family of armorFamilies) {
    const pieces = groups(family.name)
    assert(pieces.length >= 1 && pieces.length <= 3)
    assert.equal(pieces.length,new Set(pieces.map(p=>p.path)).size)
  }
})

test('macro armour: the only shared artwork is Mithril Shirt / Plated Leather, BC1 is never refitted', () => {
  assert.equal(armorIcons.size,68)
  assert.deepEqual(armorPieces.filter(p=>p.path === 'upbody_i.armor_t47_u_i00').map(p=>p.id).sort(),[397,398])
  const raw:Record<string,string> = art
  for (const [i,piece] of armorPieces.entries()) {
    const rgba = armorIcons.get(piece.path)!
    assert.equal(rgba.length,4096)
    assert.deepEqual(macroPreview(rgba),rgba)
    const bytes = macroNative(i+1,Buffer.from(rgba).toString('base64'))
    assert.equal(Buffer.from(bytes).toString('base64'),raw[piece.path])
  }
})
