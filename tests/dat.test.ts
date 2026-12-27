import assert from 'node:assert/strict'
import test from 'node:test'
import { getSchema, type Cells, type Document } from 'datelier/sdk'
import { extractDat, type DatRow } from '../src/catalog/dat.ts'

const ascf = (text: string) => ({ text, mode: 'u' as const, terminated: true })

// Use the SDK's real field layout and detached values, not filename heuristics.
function document(profile: string, cells: Cells[]): Document {
  return {
    path: 'renamed.dat', profile, rowCount: cells.length, schema: getSchema(profile),
    container: 'GamekitData413', crcProfile: 'GamekitData413', sha256: '0'.repeat(64),
    select() { return cells },
  }
}

function collect(profile: string, ...cells: Cells[]) {
  const rows: DatRow[] = []
  extractDat(document(profile, cells), row => rows.push(row))
  return rows
}

test('skill references retain the level, raw text and separate icon slots, not animation or enchant tokens', () => {
  const rows = collect('skillgrp', {
    skill_id: 1086, skill_level: 1, icon: 'icon.skill1086', icon_panel: ' ICon.Panel_1 ',
    animation: 'Fake.Skill', visual_effect: 'Fake.Spell', enchant_icon: ascf('power01'),
  }, { skill_id: 1086, skill_level: 2, icon: 'NoNe', icon_panel: ' ' })
  assert.deepEqual(rows, [
    { index: 0, key: { skill_id: 1086, skill_level: 1 }, label: '', refs: [
      { field: 'icon', value: 'icon.skill1086' }, { field: 'icon_panel', value: ' ICon.Panel_1 ' },
    ] },
    { index: 1, key: { skill_id: 1086, skill_level: 2 }, label: '', refs: [] },
  ])
})

test('links are restricted to resource fields; tuple coordinates and repeated slots stay addressable', () => {
  const [item] = collect('etcitemgrp', { id: 8, icon: ['', 'Icon.A', '', 'Icon.A', 'None'],
    mesh_tex_pair_tex: ['Unknown.Texture'], mesh_tex_pair_mesh: ['Icon.Mesh'],
    drop_mesh1: 'Another.Mesh', item_sound: 'Icon.Sound', fort: 'icon.blue_tab' })
  assert.deepEqual(item!.refs, [
    { field: 'icon[1]', value: 'Icon.A' }, { field: 'icon[3]', value: 'Icon.A' },
    { field: 'fort', value: 'icon.blue_tab' }, { field: 'mesh_tex_pair_tex[0]', value: 'Unknown.Texture' },
  ])
  const [mantle] = collect('mantleexception', { id: 42, entries: [[1, ascf('')], [4, ascf('MFighter.Group.T')]] })
  assert.deepEqual(mantle!.refs, [{ field: 'entries[1].resource', value: 'MFighter.Group.T' }])
  const [char] = collect('chargrp', { ordinal: 3, hair_tab: ['Fighter.Mesh', 'MFighter.Tex', '', 'Fighter.Tex'],
    p1: ['Fighter.Mesh'], p2: ['FFighter.Tex'], voice_snd_hand: ['Icon.Sound'] })
  assert.deepEqual(char!.key, { ordinal: 3 })
  assert.deepEqual(char!.refs.map(r => r.field), ['hair_tab[1]', 'hair_tab[3]', 'p2[0]'])
})

test('names in different storage forms are labels, never inferred texture links', () => {
  for (const [profile, name] of [['skillname', ascf('Спешка')], ['itemname', 'Спешка '], ['npcname', ascf('Спешка\0')]] as const) {
    const [row] = collect(profile, { id: 9, level: 2, name, description: ascf('icon.skill1086') })
    assert.equal(row!.label, 'Спешка')
    assert.deepEqual(row!.refs, [])
    assert.deepEqual(row!.key, profile === 'skillname' ? { id: 9, level: 2 } : { id: 9 })
  }
  assert.deepEqual(collect('commandname', { name: ascf('command') })[0]!.key, { name: ascf('command') })
  assert.deepEqual(collect('eula', { eula: ascf('icon.skill1086') })[0]!.key, {})
  assert.deepEqual(collect('creditgrp', { id: 1, html: ascf('a.htm'), image: ascf('UITex.Group.Credits') })[0]!.refs,
    [{ field: 'image', value: 'UITex.Group.Credits' }])
})

test('additional DAT profiles follow their own field semantics', () => {
  const cases: [string, Cells, string[]][] = [
    ['vehiclepartsgrp', { id: 1, mshtex_mesh: ['Ship.Hull'], mshtex_tex: ['ShipTex.Group.Hull'] }, ['mshtex_tex[0]']],
    ['actionname', { id: 1, cmd: ascf('Action'), icon: ascf('Icon.A') }, ['icon']],
    ['productname', { id: 1, icon: 'icon.A', str: ascf('Item.Sample') }, ['icon']],
    ['hennagrp', { id: 1, icon: ascf('icon.A') }, ['icon']],
    ['goodsicon', { id: 1, icon: 'icon.A' }, ['icon']],
    ['npcgrp', { tag: 1, mesh: 'Npc.A', tex1: ['NpcTex.A'], tex2: ['NpcTex.B'], snd1: ['Npc.Snd'],
      icon: 'icon.npc', npcend: [[ascf('Unknown.Row')]] }, ['tex1[0]', 'tex2[0]', 'icon']],
    ['weapongrp', { id: 1, icons: ['icon.A'], wpn_mesh: [['Wpn.M', 0]], wpn_tex: ['WpnTex.T'] },
      ['wpn_tex[0]', 'icons[0]']],
    ['armorgrp', { id: 1, m_HumnFigh_texture: ['M.T'], NPC_add_texture: ['Npc.T'],
      m_HumnFigh_add_mesh: [['P.M', 1, 2]] }, ['m_HumnFigh_texture[0]', 'NPC_add_texture[0]']],
    ['zonename', { nbr: 1, map: ascf('Map.Texture') }, ['map']],
    ['castlename', { id: 1, extra1: ascf('Patch.Castle'), extra4: ascf('Just.Text') }, ['extra1']],
    ['symbolname', { id: 1, filename: ascf('smile'), alias: ascf('symbol.imoticon001') }, ['alias']],
  ]
  for (const [profile, cells, expected] of cases) {
    assert.deepEqual(collect(profile, cells)[0]!.refs.map(r => r.field), expected, profile)
  }
})

test('virtual occurrences and duplicate rows survive even without a single texture', () => {
  const rows = collect('skillsoundgrp', ...[1, 2].map(occurrence => ({
    skill_id: 7, skill_level: 1, occurrence, spelleffect_sound_1: 'Sound.Example',
  })))
  assert.deepEqual(rows.map(row => row.key.occurrence), [1, 2])
  assert.deepEqual(rows.flatMap(row => row.refs), [])
  const partial = { ...document('eula', []), rowCount: 1 }
  assert.throws(() => extractDat(partial, () => assert.fail()), /DAT/)
})

test('one projection per table, cooperative cancellation and no unused rows filtered', () => {
  const doc = document('skillname', Array.from({ length: 1100 }, (_, id) => ({ id, level: 1 })))
  const read = doc.select
  let reads = 0, count = 0
  doc.select = (...args) => { reads++; return read(...args) }
  assert.throws(() => extractDat(doc, () => { count++ }, () => {
    if (count >= 8) throw new Error('cancel')
  }), /cancel/)
  assert.equal(reads, 1)
  assert(count < doc.rowCount)
  assert.throws(() => extractDat(doc, () => assert.fail(), () => { throw new Error('cancel') }), /cancel/)
  assert.equal(reads, 1)
})
