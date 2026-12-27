import assert from 'node:assert/strict'
import test from 'node:test'
import { joinSkillRows, readSkills } from '../src/skills/client.ts'
import { indexResources, requiredPackages } from '../src/skills/resources.ts'
import { fixture } from './fixture.ts'

const raw = {
  skill_id: 1086, skill_level: 1, icon: 'Sample.Tile', icon_panel: 'Sample.Group.Alt',
  enchant_icon: 'Fake.Marker', enchanted: 0, enchant_skill_level: 0,
  is_debuff: 0, icon_type: 2, operate_type: 1, is_magic: 1, cast_range: 400,
}
const second = { ...raw, skill_level: 101, enchanted: 1, enchant_skill_level: 2, is_debuff: 1 }
const shared = { ...raw, skill_id: 937, icon: 'sample.group.Tile', icon_panel: 'None' }
const talent = { slot: '88/master/20', skillId: 93615, icon: 'TalentIcon_93386' }

test('skill names join at exact ranks, NPC animation is evidence at skill level only', () => {
  const [normal, enchant, other] = joinSkillRows([raw, second, shared], {
    ru: [{ id: 1086, level: 101, name: { text: 'Ускорение\0', mode: 'u', terminated: true } }],
    en: [{ id: 1086, level: 1, name: 'Haste' }], npc: [{ skill_id: 1086 }],
  })
  assert.equal(normal!.nameRu, '')
  assert.equal(normal!.nameEn, 'Haste')
  assert.equal(normal!.isDebuff, false)
  assert.equal(enchant!.isDebuff, true)
  assert.equal(enchant!.nameEn, '')
  assert.equal(enchant!.nameRu, 'Ускорение')
  assert.equal(enchant!.enchantSkillLevel, 2)
  assert.equal(enchant!.enchanted, true)
  assert.equal(normal!.hasNpcAnimation && enchant!.hasNpcAnimation, true)
  assert.equal(other!.hasNpcAnimation, false)
})

test('duplicate keys, ambiguous sources and malformed records do not become silently editable', async () => {
  assert.throws(() => joinSkillRows([raw, raw]), /1086:1/)
  const row = { id: 1086, level: 1, name: 'Haste' }
  assert.throws(() => joinSkillRows([raw], { en: [row, row] }), /1086:1/)
  assert.throws(() => joinSkillRows([{ ...raw, skill_level: null }]), /skill_level/)
  await assert.rejects(readSkills(new Map()), /skillgrp.dat/)
  await assert.rejects(readSkills(new Map([['skillgrp.dat', new Uint8Array()], ['SKILLGRP.dat', new Uint8Array()]])), /skillgrp.dat/i)
})

test('physical reverse index includes all aliases, distinct slots and ranks, never enchant tokens', () => {
  const rows = joinSkillRows([raw, second, shared])
  assert.deepEqual(requiredPackages(rows), ['sample.utx'])
  assert.deepEqual(requiredPackages(rows, [talent]), ['sample.utx','scrydeicon.utx'])
  const { filename, bytes } = fixture()
  const index = indexResources(rows, new Map([[filename, bytes]]))
  const tile = index.resolve('Sample.Tile').target!
  assert.equal(tile.path, 'Group.Tile')
  assert.equal(index.uses(tile).length, 3)
  assert.equal(index.uses(index.resolve('Sample.Alt').target!).length, 2)
  assert.equal(index.links.length, 5)
  assert.equal(new Set(index.links.map(link => link.reference.toLowerCase())).size, 3)
  assert(index.links.every(link => link.match.target))
  assert.equal(index.textures.length, 2)
  assert.deepEqual(index.shared, [tile])
  assert.equal(index.links.filter(link => link.field === 'icon').length, 3)
  assert.equal(index.links.filter(link => link.field === 'icon_panel').length, 2)
  for (const texture of index.textures) {
    assert.equal(texture.info.levels.length, 2)
    for (const [level, mip] of texture.info.levels.entries()) {
      const pixels = index.pixels(texture, level)
      assert.equal(pixels.width, mip.width)
      assert.equal(pixels.height, mip.height)
      assert.equal(pixels.rgba.length, mip.width * mip.height * 4)
    }
  }
})

test('a talent icon is a separate qualified reference, not a skill ID or a fallback to any package', () => {
  const { links } = indexResources([], new Map(), [talent])
  assert.equal(links.length, 1)
  assert.equal(links[0]?.field, 'talent')
  assert.equal(links[0]?.reference, 'ScrydeIcon.Talent_Window.TalentIcon_93386')
  assert.equal(links[0]?.match.reason, 'package-missing')
  assert.throws(() => indexResources([], new Map(), [{ ...talent, icon: 'Icon.Tile' }]))
})

test('a duplicate package or damaged file never becomes a resolved physical target', () => {
  const rows = joinSkillRows([raw])
  const { bytes } = fixture()
  const files = new Map([['a/Sample.utx', bytes], ['b/Sample.utx', bytes]])
  const index = indexResources(rows, files)
  const result = index.resolve('Sample.Tile')
  assert.equal(result.reason, 'package-ambiguous')
  assert.equal(result.candidates.length, 2)
  assert.equal(index.possibleUses(result.candidates[0]!).length, 1)
  assert.equal(index.uses(result.candidates[0]!).length, 0)
  assert.equal(index.textures.length, 0)
  const damaged = indexResources(rows, new Map([['Sample.utx', bytes.slice(0, 5)]]))
  assert.deepEqual(damaged.links.map(link => link.match.status), ['unavailable', 'unavailable'])
})
