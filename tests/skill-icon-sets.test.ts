import assert from 'node:assert/strict'
import test from 'node:test'
import { version as setVersion } from '../src/sets/library.ts'
import { snapshotOf } from '../src/deploy/journal.ts'
import {
  current, duplicate, edit, editSkillIcons, exportSet, fresh, importSet, MAX_SET_BYTES,
  parseSnapshot, recover, restore, snapshot,
} from '../src/sets/index.ts'
import { readLibraryRow } from '../src/sets/store.ts'
import { decodeSkillIcons, parseSkillIcons, skillIconDefaults } from '../src/skill-icons/settings.ts'

const image = Buffer.alloc(32 * 32 * 4, 33).toString('base64')
const skill = { id: 1086, field: 'icon', levels: [1, 101], image, allowShared: false } as const
const talent = { cardId: 0, image: Buffer.alloc(64 * 64 * 4, 255).toString('base64'), allowShared: true }
const icons = { skills: [skill], talents: [talent] }
const empty = { skillIcons: skillIconDefaults, skillIconsEnabled: false }
const noWrite = () => assert.fail('Unexpected library write')

test('v12 gains empty, disabled skill icons in storage, history, portable sets and applied snapshots', () => {
  const first = fresh()
  const lib = edit(first, current(first).settings, true)
  const { skillIcons, skillIconsEnabled, macros, macrosEnabled, triggers: _triggers, triggersEnabled: _triggersEnabled,
    systemMessages: _messages, systemMessagesEnabled: _messagesOn, id, name, history, updated, ...config } = current(lib)
  assert.deepEqual({ skillIcons, skillIconsEnabled }, empty)
  const prior = { ...config, enabled: history[0]!.enabled, at: history[0]!.at }
  const old = { id, name, updated, history: [prior], ...config }
  const row = { schema: 13, revision: 'previous', library: { active: id, sets: [old] } }
  const before = structuredClone(row)
  const writes: unknown[] = []
  const next = readLibraryRow(row, (key, value) => {
    assert.equal(key, 'library')
    writes.push(value)
  })
  assert.equal(next.schema, setVersion + 1)
  assert.notEqual(next.revision, row.revision)
  assert.deepEqual(next.library, lib)
  assert.deepEqual(row, before)
  assert.deepEqual(writes, [next])
  assert.deepEqual(readLibraryRow(structuredClone(next), noWrite), next)

  const journal = { id, name, version: 12, ...config }
  const file = { format: 'pro-at-home/set', version: 12, name, ...config }
  const saved = structuredClone(journal)
  assert.deepEqual(parseSnapshot(journal), { ...journal, version: setVersion, ...empty, macros, macrosEnabled, triggers: [], triggersEnabled: false,
    systemMessages: { preset: 'standard' }, systemMessagesEnabled: false })
  assert.deepEqual(journal, saved)
  for (const result of [recover(fresh(), journal), importSet(fresh(), JSON.stringify(file))]) {
    assert.deepEqual(current(result).skillIcons, skillIconDefaults)
    assert(!current(result).skillIconsEnabled)
    assert(current(result).enabled)
  }
  assert.throws(() => parseSnapshot({ ...journal, ...empty }))
  assert.throws(() => importSet(fresh(), JSON.stringify({ ...file, ...empty })))
  assert.throws(() => readLibraryRow({ ...next, schema: 13 }, noWrite))
})

test('icon edits are immutable and independent, including disabled styles, restore, duplicate and imports', () => {
  const first = fresh()
  const draft = structuredClone(icons)
  const stored = editSkillIcons(first, draft, true)
  draft.skills.pop()
  assert.deepEqual(current(stored).skillIcons, icons)
  assert(Object.isFrozen(current(stored).skillIcons.skills[0]!.levels))
  assert(Object.isFrozen(current(stored).skillIcons.talents[0]))
  assert.equal(editSkillIcons(stored, structuredClone(icons)), stored)
  const separate = edit(stored, current(stored).settings, true)
  const disabled = editSkillIcons(separate, icons, false)
  const item = current(disabled)
  assert(!item.skillIconsEnabled)
  assert(item.enabled)
  assert.equal(item.history.length, 3)
  assert.deepEqual(item.history[2]!.skillIcons, skillIconDefaults)
  assert.deepEqual(current(restore(disabled, item.id, 0)).skillIcons, icons)
  assert(current(restore(disabled, item.id, 0)).skillIconsEnabled)
  assert.deepEqual(current(restore(disabled, item.id, 2)).skillIcons, skillIconDefaults)
  for (const copy of [duplicate(disabled, item.id), recover(first, snapshot(item)), importSet(first, exportSet(item))]) {
    assert(!current(copy).skillIconsEnabled)
    assert.deepEqual(current(copy).skillIcons, icons)
    assert.equal(current(copy).history.length, 0)
  }
  const row = { schema: setVersion + 1, revision: 'current', library: structuredClone(disabled) }
  assert.deepEqual(readLibraryRow(row, noWrite).library, disabled)
})

test('decode emits exact rank lists, independent image bytes, panel and approval fields', () => {
  const panel = { ...skill, field: 'icon_panel' as const, allowShared: true }
  const data = { ...icons, skills: [skill, panel] }
  const result = decodeSkillIcons(data)
  assert.deepEqual(result.skills[0], { id: 1086, field: 'icon', select: { kind: 'levels', levels: [1, 101] },
    image: { width: 32, height: 32, rgba: new Uint8Array(4096).fill(33) }, allowShared: false })
  assert.equal(result.skills[1]!.field, 'icon_panel')
  assert(result.skills[1]!.allowShared)
  assert.deepEqual(result.talents[0], { cardId: 0, allowShared: true,
    image: { width: 64, height: 64, rgba: new Uint8Array(16384).fill(255) } })
  result.skills[0]!.image.rgba.fill(0)
  assert.equal(result.skills[1]!.image.rgba[0], 33)
  assert.equal(decodeSkillIcons(data).skills[0]!.image.rgba[0], 33)
})

test('current format rejects invalid shapes and non-canonical RGBA even when disabled or hidden in history', () => {
  const lib = editSkillIcons(fresh(), icons, false)
  const item = current(lib)
  const file = JSON.parse(exportSet(item))
  const row = { schema: setVersion + 1, revision: 'saved', library: { active: item.id, sets: [item] } }
  for (const bad of [{ skillIconsEnabled: 1 }, { skillIcons: undefined }, { skillIcons: { ...icons, file: 'icon.utx' } },
    { skillIcons: { ...icons, talents: [talent, talent] } }, { skillIcons: { ...icons, skills: [skill, { ...skill, levels: [101] }] } }]) {
    assert.throws(() => importSet(lib, JSON.stringify({ ...file, ...bad })))
    assert.throws(() => parseSnapshot({ ...snapshot(item), ...bad }))
    const history = [{ ...item.history[0], ...bad }]
    assert.throws(() => readLibraryRow({ ...row, library: { active: item.id, sets: [{ ...item, history }] } }, noWrite))
  }
  for (const invalid of [{ levels: [1, 1] }, { levels: [] }, { levels: [0] }, { levels: [1.01] }, { levels: [undefined] },
    { levels: Array(2) }, { levels: [Number.MAX_SAFE_INTEGER] }, { field: 'enchant_icon' }, { allowShared: 'yes' },
    { id: null }, { id: 0 }, { id: NaN }, { id: 1.1 }, { id: 1e20 }, { approval: true }, { image: talent.image },
    { image: 'data:image/png;base64,' + image }, { image: image.slice(0, -1) },
    { image: image.slice(0, -3) + 'R==' }, { image: '!' + image.slice(1) }]) {
    assert.throws(() => parseSkillIcons({ skills: [{ ...skill, ...invalid }], talents: [] }))
  }
  for (const bad of [{ cardId: -1 }, { cardId: 346 }, { image }, { allowShared: 1 }, { name: 'X' }])
    assert.throws(() => parseSkillIcons({ skills: [], talents: [{ ...talent, ...bad }] }))
  const accessor = Object.defineProperty({ ...skill }, 'levels', { get: () => assert.fail('Getter called') })
  const shared = [{ ...talent, cardId: 40 }, { ...talent, cardId: 56 }]
  assert.equal(parseSkillIcons({ skills: [], talents: shared }).talents.length, 2)
  assert.throws(() => parseSkillIcons({ skills: [], talents: [shared[0], {
    ...shared[1], image: Buffer.alloc(16384, 99).toString('base64'),
  }] }))
  assert.throws(() => parseSkillIcons({ ...icons, skills: [accessor] }), /икон/i)
  assert.throws(() => decodeSkillIcons({ ...icons, skills: [skill, skill] }))
})

test('portable sets can exceed a profile journal without serializing skill pixels in other resource logs', () => {
  const data = { ...icons, skills: Array.from({ length: 15 }, (_, i) => ({ ...skill, id: i + 1 })) }
  const lib = editSkillIcons(fresh(), data, true)
  const active = current(lib)
  const portable = exportSet(active)
  assert(Buffer.byteLength(portable) > 65536 && Buffer.byteLength(portable) < MAX_SET_BYTES)
  assert.deepEqual(current(importSet(fresh(), portable)).skillIcons, data)
  const stored = snapshot(active)
  const journal = snapshotOf(stored)
  assert.deepEqual(parseSnapshot(journal), { ...stored, ...empty })
  assert.deepEqual(snapshotOf(parseSnapshot(journal)), journal, 'A repeated profile apply sees identical settings')
  assert.deepEqual(snapshot(active).skillIcons, data)
  assert.throws(() => snapshotOf({ ...stored, skillIcons: { ...data, path: 'input.png' } }))
  assert.throws(() => snapshotOf({ text: 'a'.repeat(65536) }))
  const v12 = { ...JSON.parse(portable), version: 12 }
  delete v12.skillIcons
  delete v12.skillIconsEnabled
  delete v12.macros
  delete v12.macrosEnabled
  delete v12.triggers
  delete v12.triggersEnabled
  delete v12.systemMessages
  delete v12.systemMessagesEnabled
  assert.throws(() => importSet(lib, ' '.repeat(65536) + JSON.stringify(v12)), /64/)
  assert.throws(() => importSet(lib, ' '.repeat(MAX_SET_BYTES) + portable))
  assert.throws(() => importSet(lib, 'Ж'.repeat(1 + MAX_SET_BYTES / 2)))
  assert.throws(() => parseSkillIcons({ skills: Array(1025).fill(skill), talents: [] }))
  const cards = Array.from({ length: 346 }, (_, cardId) => ({ ...talent, cardId }))
  assert.throws(() => parseSkillIcons({ skills: [], talents: cards }), /7/)
  const largest = { skills: Array.from({ length: 1024 }, (_, n) => ({ ...skill, id: n + 1 })),
    talents: cards.slice(0, 79) }
  const entire = exportSet(current(editSkillIcons(fresh(), largest)))
  assert(Buffer.byteLength(entire) < MAX_SET_BYTES)
  assert.deepEqual(current(importSet(lib, entire)).skillIcons, largest)
  assert.throws(() => parseSkillIcons({ ...largest, talents: cards.slice(0, 80) }), /7/)
  assert.throws(() => parseSkillIcons({ skills: [{ ...skill, levels: Array.from({ length: 73050 }, (_, i) => i + 1) }], talents: [] }))
})
