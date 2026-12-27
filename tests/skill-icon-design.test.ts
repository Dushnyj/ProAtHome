import assert from 'node:assert/strict'
import test from 'node:test'
import { current, editSkillIcons, exportSet, fresh, importSet, MAX_SET_BYTES, restore } from '../src/sets/index.ts'
import type { IconDesign } from '../src/skill-icons/design.ts'
import { decodeSkillIcons, parseSkillIcons, sameSkillIcons, skillIconLimits } from '../src/skill-icons/settings.ts'

const rgba = (side: number, byte: number) => Buffer.alloc(side * side * 4, byte).toString('base64')
const skill = { id: 1086, field: 'icon', levels: [1, 101], image: rgba(32, 99), allowShared: false } as const
const talent = { cardId: 0, image: rgba(64, 77), allowShared: true }
const design: IconDesign = {
  base: rgba(32, 1), frame: 'corners', frameColor: '#7766aa', frameWidth: 3,
  text: 'Ур. 10', textColor: '#FFFFFF', textSize: 7, position: 'br', outline: true,
  plate: 75, plateColor: '#000000', background: '#0A1020', opacity: 0, scale: 50, tintColor: '#00FFFF', tint: 100,
}
const icons = {
  skills: [{ ...skill, design }], talents: [{ ...talent, design: { ...design, base: rgba(64, 2), textSize: 16 } }],
}

test('editable recipes survive export, history and reimport; deployment sees only the rendered images', () => {
  const parsed = parseSkillIcons(icons)
  assert.deepEqual(parsed, icons)
  assert.ok(Object.isFrozen(parsed.skills[0]!.design) && Object.isFrozen(parsed.talents[0]!.design))
  const flat = { skills: [skill], talents: [talent] }
  assert.deepEqual(parseSkillIcons(flat), flat)
  assert.deepEqual(decodeSkillIcons(parsed), decodeSkillIcons(flat))
  const lib = editSkillIcons(fresh(), icons, true)
  const saved = current(importSet(fresh(), exportSet(current(lib))))
  assert.deepEqual(saved.skillIcons, icons)
  assert.ok(sameSkillIcons(parsed, saved.skillIcons))
  assert.ok(!sameSkillIcons(parsed, flat))
  const changed = { skills: [{ ...skill, design: { ...design, base: rgba(32, 3) } }], talents: icons.talents }
  const updated = editSkillIcons(lib, changed)
  assert.deepEqual(current(updated).skillIcons, changed)
  assert.deepEqual(current(restore(updated, current(updated).id, 0)).skillIcons, icons)
  const differentTalent = { ...talent, design: { ...icons.talents[0]!.design, tint: 1 } }
  assert.ok(!sameSkillIcons(parsed, { skills: icons.skills, talents: [differentTalent] }))
})

test('recipe validation checks exact base pixels, plain properties, text and bounded style values', () => {
  const check = (d: unknown) => parseSkillIcons({ skills: [{ ...skill, design: d }], talents: [] })
  for (const bad of [null, undefined, [], {}]) assert.throws(() => check(bad))
  for (const key of Object.keys(design)) assert.throws(() => check({ ...design, [key]: null }), key)
  const invalid = [
    { base: talent.image }, { base: design.base.slice(0, -3) + 'R==' }, { frame: 'chrome' },
    { frameWidth: 0 }, { frameWidth: 4 }, { frameColor: '#fff' }, { text: '123456789' }, { text: '1234567🌙' },
    { text: 'a\nb' }, { text: '\u0081' }, { text: '\ud800' }, { textColor: '#ff00fg' }, { textSize: 6 },
    { textSize: 17 }, { position: 'cc' }, { outline: 1 }, { plate: -1 }, { plateColor: 'red' },
    { background: '#00000000' }, { opacity: 0.1 }, { scale: 49 }, { scale: 101 }, { tintColor: '#abcdef ' },
    { tint: 101 }, { tint: NaN }, { extra: 'unexpected' },
  ]
  for (const patch of invalid) assert.throws(() => check({ ...design, ...patch }), Object.keys(patch)[0]!)
  assert.throws(() => parseSkillIcons({ skills: [], talents: [{ ...talent, design }] }))
  let reads = 0
  const getter = () => { reads++; return design }
  assert.throws(() => check(Object.defineProperty({ ...design }, 'text', { get: getter })))
  assert.throws(() => parseSkillIcons({ skills: [Object.defineProperty({ ...skill }, 'design', {
    get: getter, enumerable: true,
  })], talents: [] }))
  assert.equal(reads, 0)
  assert.equal(check({ ...design, text: '123456🌙' }).skills[0]!.design!.text, '123456🌙')
})

test('base pixels and UTF-8 recipe metadata both count toward the icon budget', () => {
  const bytes = skill.image.length + Buffer.byteLength(',"design":' + JSON.stringify(design))
  const count = Math.floor(skillIconLimits.imageChars / bytes)
  const entries = Array.from({ length: count }, (_, n) => ({ ...skill, id: n + 1, design }))
  const data = { skills: entries, talents: [] }
  const portable = exportSet(current(editSkillIcons(fresh(), data)))
  assert.ok(Buffer.byteLength(portable) < MAX_SET_BYTES)
  assert.equal(current(importSet(fresh(), portable)).skillIcons.skills.length, count)
  assert.ok((count + 1) * (skill.image.length + design.base.length) < skillIconLimits.imageChars)
  assert.throws(() => parseSkillIcons({ skills: [...entries, { ...skill, id: count + 1, design }], talents: [] }), /7/)
})
