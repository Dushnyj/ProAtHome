import test from 'node:test'
import assert from 'node:assert/strict'
import { referenceIndex } from '../src/texture-links.ts'

const texture = (path: string, issue?: string) => ({ path, issue })
const icon = { name: 'Icon.utx', path: 'SysTextures/Icon.utx', textures: [
  texture('skill_i.Haste'), texture('skill_i.Four'), texture('etc_i.Four'), texture('Panel'),
  texture('Root.Panel'), texture('Nav.hp1/2x'), texture('Group.Broken', 'External palette missing'),
] }
const empty = { name: 'Other.utx', path: 'Textures/Other.utx', textures: [] }
const resolve = referenceIndex([icon, empty])

test('full paths take precedence, wrappers and literal slash in Unreal names survive', () => {
  for (const raw of ["Texture'ICON.sKiLl_i.haste'", "Engine.Texture'icon.Skill_i.Haste'", 'icon.skill_i.Haste']) {
    const link = resolve(raw)
    assert.equal(link.status, 'exact')
    assert.equal(link.target?.path, 'skill_i.Haste')
  }
  assert.equal(resolve('Icon.Panel').target?.path, 'Panel')
  assert.equal(resolve('icon.Nav.hp1/2x').status, 'exact')
  assert.equal(resolve('Icon.HASTE').status, 'unique')
  assert.equal(resolve('Icon.HASTE').target?.path, 'skill_i.Haste')
})

test('no guesses across packages, explicitly specified groups, ambiguous or unreadable objects', () => {
  assert.equal(resolve('Other.Haste').reason, 'object-missing')
  assert.equal(resolve('NoneHere.Haste').reason, 'package-missing')
  assert.equal(resolve('Icon.wrong.Haste').status, 'missing')
  const ambiguous = resolve('Icon.Four')
  assert.equal(ambiguous.status, 'ambiguous')
  assert.equal(ambiguous.target, undefined)
  assert.deepEqual(ambiguous.candidates.map(c => c.path).sort(), ['etc_i.Four','skill_i.Four'])
  assert.equal(resolve('Icon.Broken').status, 'unavailable')
  for (const raw of ['../Icon.Haste', 'Icon..Haste', 'Haste', 'Foo.', "Shader'Icon.Haste'", "Texture'Icon.Haste"]) {
    assert.equal(resolve(raw).status, 'invalid', raw)
  }
  const both = referenceIndex([icon, { ...empty, name: 'icon.utx', path: 'Textures/icon.utx' }])
  assert.equal(both('Icon.skill_i.Haste').reason, 'package-ambiguous')
  assert.equal(both('Icon.Haste').target, undefined)
  assert.equal(referenceIndex([{ ...icon, issue: 'unsupported', textures: [] }])('Icon.Haste').status, 'unavailable')
})
