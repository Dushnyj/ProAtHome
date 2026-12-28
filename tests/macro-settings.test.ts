import assert from 'node:assert/strict'
import test from 'node:test'
import { version as setVersion } from '../src/sets/library.ts'
import { snapshotOf, readJournal } from '../src/deploy/journal.ts'
import { barsProfile, vitalityProfile, type Profile } from '../src/deploy/profiles.ts'
import { digest } from '../src/deploy/storage.ts'
import { macroDefaults, macroSlotCount, parseMacros, sameMacros } from '../src/macro-icons/settings.ts'
import {
  current, duplicate, edit, editMacros, editSkillIcons, exportSet, fresh, importSet, MAX_SET_BYTES,
  parseSnapshot, recover, restore, snapshot,
} from '../src/sets/index.ts'
import { readLibraryRow } from '../src/sets/store.ts'
import { plainDesign } from '../src/studio/icon-raster.ts'

const image = Buffer.alloc(4096, 73).toString('base64')
const design = { ...plainDesign(Buffer.alloc(4096, 255).toString('base64')), text: 'А', frame: 'line' } as const
const stock = { slot: 1, image: null }
const own = { slot: 114, image, design }
const mixed = { slots: [stock, own] }
const defaults = { macros: macroDefaults, macrosEnabled: false }
const skill = { id: 1086, field: 'icon', levels: [1, 2], image, allowShared: false } as const
const skills = { skills: [skill], talents: [] }
const noWrite = () => assert.fail('Unexpected library write')

test('v13 imports, applied snapshots, rows and history keep skill artwork but gain no macro replacements', () => {
  const firstSet = editSkillIcons(fresh(), skills, true)
  const lib = edit(firstSet, current(firstSet).settings, true)
  const { id, name, history, updated, macros, macrosEnabled, triggers: _triggers, triggersEnabled: _triggersEnabled,
    systemMessages: _messages, systemMessagesEnabled: _messagesOn, ...config } = current(lib)
  const { macros: oldMacros, macrosEnabled: oldEnabled, triggers: _t, triggersEnabled: _oldOn,
    systemMessages: _oldMessages, systemMessagesEnabled: _oldMessagesOn, ...previous } = history[0]!
  assert.deepEqual({ macros, macrosEnabled }, defaults)
  assert.deepEqual({ macros: oldMacros, macrosEnabled: oldEnabled }, defaults)
  const raw = { schema: 14, revision: 'old', library: { active: id, sets: [{ id, name, updated, ...config, history: [previous] }] } }
  // The earlier history version also predates both replacements.
  const { macros: _m, macrosEnabled: _on, triggers: _old, triggersEnabled: _prev,
    systemMessages: _firstMessages, systemMessagesEnabled: _firstMessagesOn, ...first } = history[1]!
  raw.library.sets[0]!.history.push(first)
  const before = structuredClone(raw)
  const writes: unknown[] = []
  const migrated = readLibraryRow(raw, (key, value) => { assert.equal(key, 'library'); writes.push(value) })
  assert.deepEqual(raw, before)
  assert.equal(migrated.schema, setVersion + 1)
  assert.notEqual(migrated.revision, raw.revision)
  assert.deepEqual(writes, [migrated])
  assert.deepEqual(migrated.library, lib)
  assert.deepEqual(readLibraryRow(structuredClone(migrated), noWrite), migrated)
  const prior = { version: 13, id, name, ...config }
  const file = { format: 'pro-at-home/set', version: 13, name, ...config }
  assert.deepEqual(parseSnapshot(prior), { ...prior, version: setVersion, ...defaults, triggers: [], triggersEnabled: false,
    systemMessages: { preset: 'standard' }, systemMessagesEnabled: false })
  assert.deepEqual(current(importSet(lib, JSON.stringify(file))).skillIcons, skills)
  assert.deepEqual(current(recover(lib, prior)).macros, macroDefaults)
  assert.throws(() => parseSnapshot({ ...prior, ...defaults }))
  assert.throws(() => importSet(lib, JSON.stringify({ ...file, ...defaults })))
  assert.throws(() => readLibraryRow({ ...migrated, schema: 14 }, noWrite))
})

test('macro slots are canonical, immutable and keep editable originals in disabled sets and history', () => {
  const first = fresh()
  const draft = structuredClone({ slots: [own, stock] })
  const edited = editMacros(first, draft, true)
  draft.slots.pop()
  const item = current(edited)
  assert(Object.isFrozen(item.macros) && Object.isFrozen(item.macros.slots) && Object.isFrozen(item.macros.slots[1]!.design))
  assert.deepEqual(item.macros, mixed)
  assert.equal(editMacros(edited, structuredClone(mixed)), edited)
  assert(sameMacros(item.macros, parseMacros({ slots: [own, stock] })))
  assert(!sameMacros(item.macros, parseMacros({ slots: [stock, { ...own, design: { ...design, text: 'B' } }] })))
  const disabled = editMacros(edited, mixed, false)
  assert.equal(current(disabled).history.length, 2)
  assert(current(restore(disabled, item.id, 0)).macrosEnabled)
  assert.equal(current(restore(disabled, item.id, 1)).macros, macroDefaults)
  const state = current(disabled)
  for (const other of [duplicate(disabled, item.id), recover(first, snapshot(state)), importSet(first, exportSet(state))]) {
    assert(!current(other).macrosEnabled)
    assert.deepEqual(current(other).macros, mixed)
    assert.equal(current(other).history.length, 0)
  }
  assert.deepEqual(readLibraryRow({ schema: setVersion + 1, revision: 'saved', library: structuredClone(disabled) }, noWrite).library, disabled)
})

test('slot numbers, raw RGBA pad bits and recipes are strict, including disabled mod and undo history', () => {
  for (const bad of [0, -1, 115, NaN, 1.5, '2', 1e12, null]) assert.throws(() => parseMacros({ slots: [{ slot: bad, image }] }))
  for (const bad of ['', image.slice(0, -3) + 'B==', image.slice(1), image + ' ', 'data:image/png;base64,' + image,
    image.replace(/^./, ':'), Buffer.alloc(4 * 64 * 64).toString('base64'), undefined, true]) {
    assert.throws(() => parseMacros({ slots: [{ slot: 1, image: bad }] }))
    assert.throws(() => parseMacros({ slots: [{ ...own, design: { ...design, base: bad } }] }))
  }
  const accessor = Object.defineProperty({ slot: 1 }, 'image', { enumerable: true, get: () => assert.fail('Getter called') })
  const sparse = [, stock]
  for (const slots of [[own, own], [accessor], sparse, [null], [{ ...stock, design }], [{ ...own, design: undefined }],
    [{ ...own, design: { ...design, text: 'X'.repeat(9) } }], [{ ...stock, filename: 'invalid.utx' }], [{ slot: 2 }],
    [own, { ...own, image: null }], [stock, stock], Array(macroSlotCount + 1).fill(stock)]) {
    assert.throws(() => parseMacros({ slots }))
  }
  const lib = editMacros(fresh(), mixed, false)
  const item = current(lib), file = JSON.parse(exportSet(item))
  for (const bad of [{ macrosEnabled: 1 }, { macrosEnabled: undefined }, { macros: {} }, { macros: undefined },
    { macros: { slots: [stock, stock] } }, { macros: { slots: [], path: 'input.png' } }]) {
    assert.throws(() => importSet(lib, JSON.stringify({ ...file, ...bad })))
    assert.throws(() => parseSnapshot({ ...snapshot(item), ...bad }))
    const history = [{ ...item.history[0], ...bad }]
    assert.throws(() => readLibraryRow({ schema: setVersion + 1, revision: 'bad', library: {
      active: item.id, sets: [{ ...item, history }],
    } }, noWrite))
  }
})

const full = { slots: Array.from({ length: macroSlotCount }, (_, index) => ({ ...own, slot: index + 1 })) }
test('a full macro library stays portable and shares the combined UTF-8 limit with skills and talents', () => {
  const large = {
    skills: Array.from({ length: 1024 }, (_, n) => ({ ...skill, id: n + 1 })),
    talents: Array.from({ length: 79 }, (_, cardId) => ({
      cardId, allowShared: true, image: Buffer.alloc(64 * 64 * 4, 33).toString('base64'),
    })),
  }
  const lib = editMacros(editSkillIcons(fresh(), skills, true), full, true)
  const json = exportSet(current(lib))
  assert(Buffer.byteLength(json) > 1024 * 1024 && Buffer.byteLength(json) < MAX_SET_BYTES)
  assert.deepEqual(current(importSet(fresh(), json)).macros, full)
  assert.deepEqual(current(importSet(fresh(), json)).skillIcons, skills)
  assert.throws(() => editSkillIcons(lib, large), /8/)
  assert.throws(() => editMacros(editSkillIcons(fresh(), large), full), /8/)
  assert.deepEqual(current(lib).skillIcons, skills)
  assert.deepEqual(current(lib).macros, full)
})

// The journal reader sees only a local, checksummed byte sequence. No game files.
async function log(profile: Profile, value: unknown) {
  const base = '1'.repeat(64)
  const history = [{ kind: 'apply', at: new Date().toISOString(), base, before: base, after: '2'.repeat(64), snapshot: value }]
  const body = { file: profile.filename, history, pending: null }
  const sha256 = await digest(new TextEncoder().encode(JSON.stringify(body)))
  const file = new File([JSON.stringify({ version: profile.journalVersion, sha256, ...body })], profile.logName)
  const root = { getDirectoryHandle: async () => ({ getFileHandle: async () => ({ getFile: async () => file }) }) }
  return readJournal(root as unknown as FileSystemDirectoryHandle, profile)
}

test('only patch.utx can replay macro pixels; old logs keep their original bounds and checksums', async () => {
  const set = current(editSkillIcons(editMacros(fresh(), full, true), skills, true))
  const saved = snapshot(set)
  const projected = snapshotOf(saved, vitalityProfile)
  assert.deepEqual(parseSnapshot(projected), { ...saved, skillIconsEnabled: false, skillIcons: { skills: [], talents: [] } })
  assert.deepEqual(parseSnapshot(snapshotOf(saved, barsProfile)), { ...parseSnapshot(projected), ...defaults })
  assert.deepEqual(snapshotOf(projected, vitalityProfile), projected)
  assert.deepEqual((await log(vitalityProfile, projected)).history[0]?.snapshot, projected)
  await assert.rejects(log(barsProfile, projected))
  const small = snapshotOf(snapshot(current(editMacros(fresh(), mixed, true))), vitalityProfile)
  await assert.rejects(log(barsProfile, small))
  await assert.rejects(log(vitalityProfile, { ...saved, macros: { slots: [stock, stock] } }))
  await assert.rejects(log(vitalityProfile, { ...saved, macros: { slots: Array(200).fill(stock) }, text: 'A'.repeat(65536) }))
  assert.throws(() => snapshotOf({ ...saved, text: 'A'.repeat(65536) }, vitalityProfile))
  assert.throws(() => snapshotOf({ ...saved, macros: { slots: [stock, stock] } }, barsProfile))
  const { macros, macrosEnabled, triggers: _triggers, triggersEnabled: _triggersEnabled,
    systemMessages: _messages, systemMessagesEnabled: _messagesOn, ...prior } = saved
  const old = { ...prior, version: 13 }
  const journal = snapshotOf(old, vitalityProfile)
  assert.deepEqual((await log(vitalityProfile, journal)).history[0]?.snapshot, journal)
  assert.deepEqual(parseSnapshot(journal).macros, macroDefaults)
  assert.deepEqual({ macros, macrosEnabled }, { macros: full, macrosEnabled: true })
})
