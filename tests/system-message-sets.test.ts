import assert from 'node:assert/strict'
import test from 'node:test'
import { snapshotOf } from '../src/deploy/journal.ts'
import { vitalityProfile } from '../src/deploy/profiles.ts'
import { canReset, current, duplicate, editSystemMessages, editTriggers, EditHistory, exportSet, fresh,
  importSet, parseSnapshot, recover, resetSection, restore, setEnabled, snapshot } from '../src/sets/index.ts'
import { readLibraryRow } from '../src/sets/store.ts'
import { messagesFor } from '../src/sets/messages.ts'
import { generateMessages } from '../src/system-messages/presets.ts'
import { catalogue } from '../src/system-messages/catalogue.ts'
import { messageDifferences } from '../src/studio/message-labels.ts'
import type { MessageSettings } from '../src/system-messages/settings.ts'

const defaults = { systemMessages: { preset: 'standard' }, systemMessagesEnabled: false }
const settings: MessageSettings = {
  preset: 'pvp',
  groups: [{ group: 'resources', color: '#999999' }],
  events: [{ id: 27, message: { ru: 'Нет маны', en: 'No mana' }, screen: { position: 7, duration: 3 } },
    { id: 24, color: '#BBDDFF' }],
}
const noWrite = () => assert.fail('Unexpected library write')

test('v15 library, history, JSON and old UTX snapshots acquire disabled standard messages once', () => {
  const lib = editTriggers(fresh(), [{ id: 1086 }])
  const { history, systemMessages, systemMessagesEnabled, ...item } = current(lib)
  const { systemMessages: _m, systemMessagesEnabled: _on, ...previous } = history[0]!
  assert.deepEqual({ systemMessages, systemMessagesEnabled }, defaults)
  const row = { schema: 16, revision: 'v15', library: { active: item.id, sets: [{ ...item, history: [previous] }] } }
  const writes: unknown[] = []
  const next = readLibraryRow(structuredClone(row), (_, value) => writes.push(value))
  assert.equal(next.schema, 18)
  assert.deepEqual(next.library, lib)
  assert.notEqual(next.revision, row.revision)
  assert.deepEqual(writes, [next])
  assert.deepEqual(readLibraryRow(structuredClone(next), noWrite), next)
  assert.throws(() => readLibraryRow({ ...next, schema: 16 }, noWrite))
  const { updated: _u, id, ...config } = item
  const prior = { version: 15, id, ...config }
  assert.deepEqual(parseSnapshot(prior), snapshot(current(lib)))
  assert.deepEqual(snapshotOf(prior), { ...prior, triggers: [], triggersEnabled: false })
  assert.throws(() => parseSnapshot({ ...prior, ...defaults }))
  const json = JSON.stringify({ format: 'pro-at-home/set', version: 15, ...config })
  assert.deepEqual(current(importSet(lib, json)).systemMessages, defaults.systemMessages)
})

test('v16 assigns old edits to their own selected preset, including older versions and portable files', () => {
  const lib = fresh()
  const item = current(lib)
  const { id, name, version: _version, ...base } = snapshot(item)
  const { preset: _key, ...edits } = settings
  const old = { ...base, systemMessages:{preset:'combat',...edits}, systemMessagesEnabled:true }
  const writes:unknown[] = []
  const migrated = readLibraryRow({schema:17,revision:'old',library:{active:id,sets:[
    { ...item, ...old, history:[{...base,at:1,systemMessages:settings}] },
  ]}},(_,value)=>writes.push(value))
  assert.equal(migrated.schema,18)
  assert.deepEqual(writes,[migrated])
  assert.deepEqual(readLibraryRow(structuredClone(migrated),noWrite),migrated)
  const json = JSON.stringify({format:'pro-at-home/set',version:16,name,...old})
  const legacy = {version:16,id,name,...old}
  for (const copy of [current(migrated.library),current(importSet(lib,json)),parseSnapshot(legacy)]) {
    assert.deepEqual(messagesFor(copy.systemMessages),old.systemMessages)
    assert.deepEqual(messagesFor(copy.systemMessages,'hunt'),{preset:'hunt'})
  }
  const prior = current(restore(migrated.library,id,0))
  assert.deepEqual(messagesFor(prior.systemMessages),settings)
  assert.deepEqual(messagesFor(prior.systemMessages,'combat'),{preset:'combat'})
  assert.deepEqual(snapshotOf(legacy,vitalityProfile),{...legacy,...defaults})
  assert.throws(()=>parseSnapshot({...legacy,version:17}))
  assert.throws(()=>parseSnapshot({...legacy,systemMessages:current(migrated.library).systemMessages}))
})

test('preset switches, reset and undo isolate event, group, screen and both translations', () => {
  const combat:MessageSettings = {
    preset:'combat',groups:[{group:'resources',color:'#118833',screen:false}],
    events:[{id:27,color:'#ABCDEF',message:{ru:'Срыв',en:'Interrupted'},screen:{position:4,speed:1,duration:4,text:{ru:'Стоп',en:'Stop'}}}],
  }
  const hunt:MessageSettings = {
    preset:'hunt',groups:[{group:'resources',color:'#AA3300'}],
    events:[{id:27,screen:false,message:{ru:'Отмена',en:'Canceled'}}],
  }
  const combatSet = editSystemMessages(fresh(),combat,true)
  const before = current(combatSet).systemMessages
  assert.deepEqual(messagesFor(before,'hunt'),{preset:'hunt'})
  const both = editSystemMessages(combatSet,hunt)
  const item = current(both), book = item.systemMessages
  assert.deepEqual(messagesFor(before),combat)
  assert.deepEqual(messagesFor(book),hunt)
  assert.deepEqual(messagesFor(book,'combat'),combat)
  assert.deepEqual(messagesFor(book,'compact'),{preset:'compact'})
  const clean = editSystemMessages(both,messagesFor(book,'standard'))
  assert.deepEqual(generateMessages('ru',messagesFor(current(clean).systemMessages)),[])
  assert(!canReset(current(clean),'systemMessages'))
  for (const copy of [duplicate(clean,item.id),recover(fresh(),snapshot(current(clean))),
    importSet(fresh(),exportSet(current(clean))),
    readLibraryRow({schema:18,revision:'ok',library:structuredClone(clean)},noWrite).library]) {
    const saved = current(copy).systemMessages
    assert.deepEqual(saved, current(clean).systemMessages)
    assert.deepEqual(messagesFor(saved,'combat'),combat)
    assert.deepEqual(messagesFor(saved,'hunt'),hunt)
  }
  assert.deepEqual(current(restore(clean,item.id,0)).systemMessages,book)
  const reset = resetSection(both,'systemMessages')
  assert(!canReset(current(reset),'systemMessages'))
  assert.deepEqual(messagesFor(current(reset).systemMessages),{preset:'hunt'})
  assert.deepEqual(messagesFor(current(reset).systemMessages,'combat'),combat)
  const undo = new EditHistory()
  undo.record('systemMessages',both,reset)
  assert.deepEqual(current(undo.undo(reset,'systemMessages')).systemMessages,book)
  assert.deepEqual(snapshotOf(snapshot(item),vitalityProfile),{...snapshot(item),...defaults})
})

test('switches change only the selector in version comparisons; edits are labelled by preset', () => {
  const lib = editSystemMessages(fresh(),{preset:'combat',events:[{id:27,color:'#111111'}]})
  const hunt = editSystemMessages(lib,{preset:'hunt',events:[{id:27,color:'#222222'}]})
  const combat = editSystemMessages(hunt,messagesFor(current(hunt).systemMessages,'combat'))
  const switches = messageDifferences(current(hunt).systemMessages,current(combat).systemMessages)
  assert.equal(switches.length,1)
  const edits = messageDifferences(current(lib).systemMessages,current(combat).systemMessages)
  assert.equal(edits.length,1)
  assert.match(edits[0]![0]!,/Охота|Hunting/)
  assert.equal(edits[0]![2],'#222222')
  const standard = editSystemMessages(combat,{preset:'standard',events:[{id:27,color:'#333333'}]})
  const book = current(standard).systemMessages
  for (const [preset,color] of [['combat','#111111'],['hunt','#222222'],['standard','#333333']] as const)
    assert.equal(messagesFor(book,preset).events?.[0]?.color,color)
  assert.deepEqual(messagesFor(current(resetSection(standard,'systemMessages')).systemMessages),{preset:'standard'})
})

test('each preset has its own journal budget, including inactive drafts in imported sets', () => {
  const events = catalogue.filter(e=>e.editable).slice(0,40).map(({id,original})=>({
    id,message:{ru:original.ru.padEnd(475,'я'),en:original.en.padEnd(475,'a')},
  }))
  const first = editSystemMessages(fresh(),{preset:'hunt',events})
  const next = editSystemMessages(first,{preset:'combat',events})
  const item = current(next)
  assert(Buffer.byteLength(JSON.stringify(item.systemMessages))>64*1024)
  assert.deepEqual(current(importSet(fresh(),exportSet(item))).systemMessages,item.systemMessages)
  assert.deepEqual(snapshotOf(snapshot(item),vitalityProfile),{...snapshot(item),...defaults})
  const raw = JSON.parse(exportSet(item))
  const extra = catalogue.filter(e=>e.editable).slice(40,55).map(({id,original})=>({
    id,message:{ru:original.ru.padEnd(475,'я')},
  }))
  raw.systemMessages.overrides.hunt.events.push(...extra)
  assert.throws(()=>importSet(fresh(),JSON.stringify(raw)),/size/)
})

test('localized chat and screen settings survive editing, toggling, undo, recovery and portable copies', () => {
  const lib = fresh(), history = new EditHistory(), draft = structuredClone(settings)
  const active = editSystemMessages(lib, draft, true)
  const item = current(active)
  assert(item.systemMessagesEnabled && canReset(item, 'systemMessages'))
  assert(Object.isFrozen(messagesFor(item.systemMessages).events![0]!.message))
  assert(Object.isFrozen(messagesFor(item.systemMessages).events![0]!.screen))
  Object.assign(draft.events![0]!.message!, { ru: 'Другой текст' })
  assert.deepEqual(messagesFor(item.systemMessages), settings)
  assert.equal(editSystemMessages(active, { ...settings, events: [...settings.events!].reverse() }), active)
  assert.deepEqual(snapshotOf(snapshot(item), vitalityProfile), { ...snapshot(item), ...defaults })
  const off = setEnabled(active, 'systemMessagesEnabled', false)
  const disabled = current(off)
  for (const copy of [duplicate(off, item.id), recover(lib, snapshot(disabled)), importSet(lib, exportSet(disabled))]) {
    assert(!current(copy).systemMessagesEnabled)
    assert.deepEqual(messagesFor(current(copy).systemMessages), settings)
  }
  assert(current(restore(off, item.id, 0)).systemMessagesEnabled)
  assert.deepEqual(readLibraryRow({ schema: 18, revision: 'stored', library: structuredClone(off) }, noWrite).library, off)
  const reset = resetSection(active, 'systemMessages')
  assert(current(reset).systemMessagesEnabled && !canReset(current(reset), 'systemMessages'))
  history.record('systemMessages', active, reset)
  const back = current(history.undo(setEnabled(reset, 'barsEnabled', true), 'systemMessages'))
  assert(back.barsEnabled)
  assert.deepEqual(messagesFor(back.systemMessages), settings)
})

test('empty controls are a no-op and color gestures are scoped to one message', () => {
  const lib = fresh()
  assert.equal(editSystemMessages(lib, { preset: 'standard', groups: [], events: [{ id: 27 }] }), lib)
  const changed = editSystemMessages(lib, { preset: 'standard', events: [{ id: 27, color: '#112233' }] })
  const drag = editSystemMessages(changed, { preset: 'standard', events: [{ id: 27, color: '#332211' }] })
  assert.equal(current(drag).history.length, 1)
  const other = editSystemMessages(drag, { preset: 'standard',
    events: [{ id: 27, color: '#332211' }, { id: 24, color: '#332211' }] })
  assert.equal(current(other).history.length, 2)
  assert(!current(other).systemMessagesEnabled)
})

test('notification positions undo one selection at a time, independently of duration drags', () => {
  const choice = (position: 1 | 2, duration: number): MessageSettings =>
    ({ preset: 'standard', events: [{ id: 27, screen: { position, duration } }] })
  const first = editSystemMessages(fresh(), choice(1, 2))
  const second = editSystemMessages(first, choice(2, 2))
  const third = editSystemMessages(second, choice(1, 2))
  assert.equal(current(third).history.length, 3)
  const drag = editSystemMessages(editSystemMessages(third, choice(1, 3)), choice(1, 4))
  assert.equal(current(drag).history.length, 4)
  assert.deepEqual(messagesFor(current(drag).history[1]!.systemMessages), choice(2, 2))
})

test('invalid overrides cannot be hidden in disabled sets, history, imports or journal projections', () => {
  const lib = editSystemMessages(fresh(), settings), item = current(lib)
  const file = JSON.parse(exportSet(item))
  for (const invalid of [undefined, null, {}, { preset: 'invalid' },
    {preset:'standard',overrides:{bad:{}}}, {preset:'combat',overrides:{hunt:{preset:'combat'}}},
    {preset:'compact',overrides:{combat:{events:[{id:27,message:{ru:'$s1'}}]}}},
    {preset:'compact',overrides:{hunt:{groups:[{group:'resources',screen:1}]}}},
    {preset:'standard',overrides:{toString:{}}}, {preset:'standard',overrides:[]},
    { preset: 'standard', events: [{ id: 27, screen: { position: 0 } }] },
    { preset: 'pvp', events: [{ id: 27, message: { ru: '$s1' } }] }]) {
    const patch = { systemMessages: invalid }
    assert.throws(() => importSet(lib, JSON.stringify({ ...file, ...patch })))
    assert.throws(() => parseSnapshot({ ...snapshot(item), ...patch }))
    assert.throws(() => snapshotOf({ ...snapshot(item), ...patch }))
    assert.throws(() => readLibraryRow({ schema: 18, revision: 'bad', library: { active: item.id, sets: [
      { ...item, history: [{ ...item.history[0], ...patch }] },
    ] } }, noWrite))
  }
  assert.throws(() => parseSnapshot({ ...snapshot(item), systemMessagesEnabled: 0 }))
})
