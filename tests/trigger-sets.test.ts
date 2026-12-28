import assert from 'node:assert/strict'
import test from 'node:test'
import { version as setVersion } from '../src/sets/library.ts'
import { readJournal, snapshotOf } from '../src/deploy/journal.ts'
import { digest } from '../src/deploy/storage.ts'
import { vitalityProfile } from '../src/deploy/profiles.ts'
import { current, duplicate, edit, editTriggers, exportSet, fresh, importSet, MAX_SET_BYTES,
  parseSnapshot, recover, restore, snapshot, setEnabled, resetSection, EditHistory, canReset } from '../src/sets/index.ts'
import { readLibraryRow } from '../src/sets/store.ts'
import { decodeTriggers, parseTriggers, sameTriggers, triggerDefaults } from '../src/triggers/settings.ts'

const empty = { triggers: triggerDefaults, triggersEnabled: false }
const wind = { id: 1204, levels: [1, 2, 101], allowShared: true }
const choices = [{ id: 1086 }, wind]
const noWrite = () => assert.fail('Unexpected library write')

test('v14 migration preserves macros and history, adds disabled trigger choices exactly once', () => {
  const start = fresh()
  const lib = edit(start, current(start).settings, true)
  const { id, name, history, updated, triggers, triggersEnabled,
    systemMessages, systemMessagesEnabled, ...config } = current(lib)
  const { triggers: _t, triggersEnabled: _on,
    systemMessages: _previousMessages, systemMessagesEnabled: _previousMessagesOn, ...prev } = history[0]!
  assert.deepEqual({ triggers, triggersEnabled }, empty)
  const raw = { schema: 15, revision: 'v14', library: { active: id, sets: [{ id, name, updated, ...config, history: [prev] }] } }
  const original = structuredClone(raw)
  const writes: unknown[] = []
  const next = readLibraryRow(raw, (key, value) => { assert.equal(key, 'library'); writes.push(value) })
  assert.equal(next.schema, setVersion + 1)
  assert.notEqual(next.revision, raw.revision)
  assert.deepEqual(raw, original)
  assert.deepEqual(next.library, lib)
  assert.deepEqual(writes, [next])
  assert.deepEqual(readLibraryRow(structuredClone(next), noWrite), next)
  const prior = { version: 14, id, name, ...config }
  assert.deepEqual(parseSnapshot(prior), { ...prior, version: setVersion, ...empty, systemMessages, systemMessagesEnabled })
  assert.deepEqual(snapshotOf(prior), prior)
  const portable = { format: 'pro-at-home/set', version: 14, name, ...config }
  assert.deepEqual(current(importSet(lib, JSON.stringify(portable))).triggers, [])
  assert.throws(() => importSet(lib, JSON.stringify({ ...portable, ...empty })))
  assert.throws(() => parseSnapshot({ ...prior, ...empty }))
  assert.throws(() => readLibraryRow({ ...next, schema: 15 }, noWrite))
})

test('trigger edits do not leak through mutable drafts, order changes, disabled copies or journal projections', () => {
  const start = fresh(), draft = structuredClone([wind, { id: 1086 }] as const)
  const active = editTriggers(start, draft)
  draft[0].levels.push(202)
  const item = current(active)
  assert(item.triggersEnabled)
  assert(Object.isFrozen(item.triggers) && Object.isFrozen(item.triggers[1]) && Object.isFrozen(item.triggers[1]!.levels))
  assert.deepEqual(item.triggers, choices)
  assert.equal(editTriggers(active, [ { ...wind, levels: [101, 2, 1] }, { id: 1086, allowShared: false } ]), active)
  assert.deepEqual(decodeTriggers(item.triggers), [
    { id:1086 }, { id:1204, allowShared:true, select:{ kind:'levels', levels: [1,2,101] } },
  ])
  assert(!sameTriggers(item.triggers, parseTriggers([{id:1086}, { id:1204, levels: wind.levels }])))
  assert.deepEqual(parseSnapshot(snapshotOf(snapshot(item), vitalityProfile)), { ...snapshot(item), ...empty })
  const off = setEnabled(active, 'triggersEnabled', false)
  const disabled = current(off)
  for (const copy of [duplicate(off, item.id), recover(start, snapshot(disabled)), importSet(start, exportSet(disabled))]) {
    assert(!current(copy).triggersEnabled)
    assert.deepEqual(current(copy).triggers, choices)
  }
  assert(current(restore(off, item.id, 0)).triggersEnabled)
  assert.deepEqual(current(restore(off, item.id, 1)).triggers, [])
  assert.deepEqual(readLibraryRow({ schema: setVersion + 1, revision:'stored', library:structuredClone(off) }, noWrite).library, off)
})

test('adding, clearing, resetting and undoing triggers restore automatic switches, not unrelated settings', () => {
  const start = fresh(), history = new EditHistory()
  const on = editTriggers(start, choices)
  history.record('triggers', start, on)
  assert(canReset(current(on), 'triggers'))
  for (const cleared of [editTriggers(on, []), resetSection(on, 'triggers')]) {
    assert(!current(cleared).triggersEnabled)
    assert(!canReset(current(cleared), 'triggers'))
    history.record('triggers', on, cleared)
    const back = current(history.undo(setEnabled(cleared, 'barsEnabled', true), 'triggers'))
    assert(back.triggersEnabled && back.barsEnabled)
    assert.deepEqual(back.triggers, choices)
  }
  const undone = current(history.undo(on, 'triggers'))
  assert(!undone.triggersEnabled)
  assert.deepEqual(undone.triggers, [])
})

test('editing a manually disabled list does not reactivate it until the next first addition', () => {
  const on = editTriggers(fresh(), choices)
  const off = setEnabled(on, 'triggersEnabled', false)
  const changed = editTriggers(off, [wind])
  assert(!current(changed).triggersEnabled)
  assert.deepEqual(current(changed).triggers, [wind])
  const emptyList = editTriggers(changed, [])
  assert(!current(emptyList).triggersEnabled)
  assert(current(editTriggers(emptyList, [wind])).triggersEnabled)
})

test('strict validation still applies to disabled, imported and historical triggers', () => {
  const lib = editTriggers(fresh(), choices, false), item = current(lib)
  const file = JSON.parse(exportSet(item))
  const accessor = Object.defineProperty({ id: 4 }, 'levels', { enumerable: true, get: () => assert.fail('unexpected getter') })
  for (const invalid of [[accessor], [, wind], [{ id: 4, levels: undefined }], Object.assign([wind], { extra: 'ignored' })])
    assert.throws(() => parseTriggers(invalid), /Invalid trigger|настройки триггеров/)
  for (const bad of [null, 0, 'true', [1], [1,1], {}, [wind,wind], [null], [{id:1.5}], [{id:0}],
    [{id:1,levels:[]}], [{id:1,levels:[0]}], [{id:1,levels:[1,1]}], [{id:1,levels:[1.1]}],
    [{id:1,allowShared:'yes'}], [{id:1,field:'icon'}], [{id:1,levels:Array(73_050).fill(1)}]]) {
    const override = {triggers:bad}
    assert.throws(() => importSet(lib,JSON.stringify({...file,...override})))
    assert.throws(() => parseSnapshot({...snapshot(item),...override}))
    assert.throws(() => snapshotOf({...snapshot(item),...override}))
    assert.throws(() => readLibraryRow({ schema:setVersion + 1,revision:'bad',library:{active:item.id,sets:[
      {...item,history:[{ ...item.history[0],...override }]},
    ]}},noWrite))
  }
  assert.throws(() => parseSnapshot({ ...snapshot(item), triggersEnabled:1 }))
  assert.throws(() => parseSnapshot({ ...snapshot(item), triggersEnabled:undefined }))
})

test('a UTX journal cannot claim DAT ownership even when its checksum matches', async () => {
  const profile = vitalityProfile
  async function log(state: unknown) {
    const base = '1'.repeat(64)
    const history = [{ kind: 'apply', at: new Date().toISOString(), base, before: base, after: '2'.repeat(64), snapshot: state }]
    const body = { file: profile.filename, history, pending: null }
    const sha256 = await digest(new TextEncoder().encode(JSON.stringify(body)))
    const file = new File([JSON.stringify({ version: profile.journalVersion, sha256, ...body })], profile.logName)
    const root = { getDirectoryHandle: async () => ({ getFileHandle: async () => ({ getFile: async () => file }) }) }
    return readJournal(root as unknown as FileSystemDirectoryHandle, profile)
  }
  const active = snapshot(current(editTriggers(fresh(), choices)))
  const projected = snapshotOf(active, profile)
  assert.deepEqual((await log(projected)).history[0]?.snapshot, projected)
  await assert.rejects(log(active))
  await assert.rejects(log({ ...active, triggersEnabled:false }))
  await assert.rejects(log({ ...active, triggers:[] }))
  const clean = parseSnapshot(projected)
  await assert.rejects(log({ ...clean, systemMessagesEnabled: true }))
  await assert.rejects(log({ ...clean, systemMessages: { preset: 'pvp' } }))
  await assert.rejects(log({ ...clean, systemMessages: { preset: 'standard', events: [{ id: 27, screen: true }] } }))
})

test('large explicit ranks stay portable without inflating unrelated journals', () => {
  const settings = [{id: 4, levels:Array.from({length:20000},(_,i)=>i+1)}]
  const item = current(editTriggers(fresh(),settings))
  const json = exportSet(item)
  assert(Buffer.byteLength(json) > 65536 && Buffer.byteLength(json) < MAX_SET_BYTES)
  assert.deepEqual(current(importSet(fresh(),json)).triggers,settings)
  assert(Buffer.byteLength(JSON.stringify(snapshotOf(snapshot(item)))) < 65536)
})
