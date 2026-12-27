import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCatalog } from '../../src/catalog/index.ts'
import { browse } from '../../tools/catalog/browse.ts'
import { samples } from '../../tools/local.ts'

test('SkillGrp and SkillName have different composite keys; references and possible users are separate', async () => {
  const cat = await buildCatalog(samples().filter(s => /\/(icon.utx|skillgrp.dat|skillname-ru.dat)$/i.test(s.path)))
  const [row] = cat.findRows('scryde/SkillGrp.DAT', { skill_level: 1, skill_id: 1086 })
  assert(row)
  assert.equal(cat.findRows('scryde/skillgrp.dat', { skill_level: 1, skill_id: '1086' }).length, 0)
  assert.equal(cat.names(row)[0]?.file.profile, 'skillname')
  assert.deepEqual(cat.names(row)[0]?.key, { id: 1086, level: 1 })
  const [link] = cat.references(row)
  assert(link && link.field === 'icon' && link.value === 'icon.skill1086')
  const texture = link.match.target
  assert(texture && texture.path === 'skill_i.skill1086')
  assert.equal(cat.uses(texture).filter(r => r.row.key.skill_id === 1086 && r.field === 'icon').length, 62)
  assert.equal((await cat.pixels(texture)).width, 32)
  const ambiguous = cat.resolve('icon.skilltransform4')
  assert.equal(ambiguous.status, 'ambiguous')
  assert.equal(ambiguous.target, undefined)
  for (const t of ambiguous.candidates) {
    assert(!cat.uses(t).some(r => r.value === 'icon.skilltransform4'))
    assert(cat.possibleUses(t).some(r => r.row.key.skill_id === 2580))
  }
  const view = browse(cat)
  const q = { scope: 'links' as const, term: 'id:1086 level:1', status: '' as const }
  const page = view.query(q, 0, 50)
  assert.equal(page.total, 1)
  const detail = view.detail(page.items[0]!.id)
  const target = detail.targets[0]!
  assert.equal(target.title, texture.path)
  assert.equal(view.query({ ...q, term: '', related: target.id }, 0, 50).total, cat.uses(texture).length)
  assert.equal(view.query({ ...q, term: 'icon.skilltransform4', status: 'ambiguous' }, 0, 50).total, 4)
  const pair = view.query({ ...q, scope: 'rows' }, 0, 20)
  assert.equal(pair.total, 2, 'SkillName and SkillGrp')
  const skill = view.detail(pair.items.find(r => r.subtitle.includes('skillgrp.dat'))!.id)
  assert.equal(skill.uses, 1)
  assert.equal(skill.peers?.length, 1)
  assert.equal(view.query({ ...q, related: skill.id, term: '' }, 0, 20).total, 1)
  assert.equal((await cat.cells(row)).icon, link.value)
  await assert.rejects(cat.cells({ ...row, index: 0 }))
  assert.equal(view.query({ ...q, term: 'id:1086 level:10' }, 0, 20).total, 0)
})

test('DAT-only catalog retains source slots, joins item names, and rejects stale full fields', async () => {
  const inputs = samples().filter(f => /\/(etcitemgrp|itemname-ru)\.dat$/i.test(f.path))
  const item = inputs.find(f => f.path.endsWith('etcitemgrp.dat'))!
  const original = item.read
  let stale = false
  item.read = async () => {
    const bytes = await original()
    // Simulate a different in-memory reader result, never write back into the fixture.
    return stale ? bytes.subarray(1) : bytes
  }
  const catalog = await buildCatalog(inputs)
  const [arrow] = catalog.findRows(item.path, { id: 17 })
  assert(arrow)
  assert.equal(catalog.names(arrow)[0]?.label, 'Wooden Arrow')
  const refs = catalog.references(arrow)
  assert.deepEqual(refs.map(link => link.field), ['drop_tex1', 'icon[0]', 'mesh_tex_pair_tex[0]'])
  assert(refs.every(link => !link.match.target && link.match.reason === 'package-missing'))
  assert.equal((await catalog.cells(arrow)).id, 17)
  stale = true
  await assert.rejects(catalog.cells(arrow), /размер DAT/)
  assert.equal(catalog.references(arrow)[1]?.value, 'icon.etc_wooden_quiver_i00')
})

test('missing external palette affects only its dependents; duplicate packages never win by load order', async () => {
  const inputs = samples()
  const terrain = inputs.find(f => f.path.endsWith('/T_22_11.utx'))!
  const palette = inputs.find(f => f.path.endsWith('/T_21_24.utx'))!
  const other = { ...palette, path: 'Duplicates/T_21_24.utx' }
  for (const files of [[terrain], [other, terrain, palette]]) {
    const catalog = await buildCatalog(files)
    const external = catalog.resolve('T_22_11.Height.22_11_S')
    assert.equal(external.reason, 'object-unavailable')
    assert.equal(external.candidates[0]?.file.state, 'partial')
    const t = external.candidates[0]!
    assert.match(t.issue!, files.length === 1 ? /Нет пакета/ : /Несколько пакетов/)
    await assert.rejects(catalog.pixels(t))
    const unaffected = catalog.resolve('T_22_11.Height.22_11').target
    assert(unaffected)
    assert.equal((await catalog.pixels(unaffected)).width, unaffected.info.width)
  }
  const catalog = await buildCatalog([terrain, palette])
  const external = catalog.resolve('T_22_11.Height.22_11_S').target
  assert(external)
  assert.equal(external.dependency, palette.path)
  assert.equal((await catalog.pixels(external)).width, external.info.width)
})
