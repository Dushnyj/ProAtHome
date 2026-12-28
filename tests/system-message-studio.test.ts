import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { gameFiles } from '../src/game-language.ts'
import { current, editSystemMessages, fresh } from '../src/sets/index.ts'
import { messagesFor } from '../src/sets/messages.ts'
import { catalogue } from '../src/system-messages/catalogue.ts'
import { buildSystemMessages } from '../src/system-messages/dat.ts'
import { selectLanguage } from '../src/studio/i18n.ts'
import { MessageClient } from '../src/studio/message-client.ts'
import { messageProcessor } from '../src/studio/message-client-worker.ts'
import { Directory } from './deploy-directory.ts'

const on = {systemMessagesEnabled:true,systemMessages:{preset:'pvp'}} as const
const off = {...on,systemMessagesEnabled:false}
const dormant = {...on,systemMessages:{preset:'standard',overrides:{standard:{events:[{id:27,screen:false}]}}}} as const
const skip = process.env.TEST_SYSTEMMSG !== '1' && 'Set TEST_SYSTEMMSG=1 with local/system-messages/Scryde copies'

test('defer DAT reads, scope missing files and isolate the game language from the UI language', async () => {
  selectLanguage('game','ru')
  const d = new Directory()
  const messages = new MessageClient()
  await messages.check(d.root,false)
  assert(!messages.needsCheck(false))
  assert(messages.needsCheck(true))
  assert(!d.lookups.has('Scryde'))
  assert(!messages.blocked(off))
  await messages.check(d.root,true)
  assert(messages.issue)
  assert(!messages.needsCheck(true))
  assert(!messages.blocked(off))
  assert(messages.blocked(on))
  selectLanguage('interface','en')
  assert.equal(messages.filename,'systemmsg-ru.dat')
  assert(messages.issue)
  selectLanguage('game','en')
  assert.equal(messages.filename,'systemmsg-e.dat')
  assert.equal(messages.issue,undefined)
  assert(messages.needsCheck(false))
  d.folders.add('_ProAtHome')
  d.files.set('_ProAtHome/systemmsg-e.json',new Uint8Array([0]))
  await messages.check(d.root,false)
  assert(messages.unverified)
  assert(messages.blocked(off))
  d.files.delete('_ProAtHome/systemmsg-e.json')
  await messages.check(d.root,true)
  assert(messages.issue)
  assert(!messages.blocked(off))
  await messages.verify(d.root,false)
  assert(!d.commits.length)
})

test('a malformed, unmanaged DAT does not block unrelated enabled mods or open the other locale', async () => {
  const d = new Directory()
  d.folders.add('Scryde')
  d.files.set('Scryde/systemmsg-ru.dat',Uint8Array.of(1,2,3))
  selectLanguage('game','ru')
  const messages = new MessageClient(() => ({send:messageProcessor(),close() {}}))
  await messages.check(d.root,true)
  assert(messages.issue)
  assert(!messages.blocked(off))
  assert(messages.blocked(on))
  assert.equal(messages.change(off),null)
  await messages.verify(d.root,false)
  assert(!d.lookups.has('Scryde/systemmsg-e.dat'))
  assert(!d.commits.length)
})

for (const language of ['ru','en'] as const) {
  const file = gameFiles[language].systemMessages
  const path = 'Scryde/' + file
  const other = language === 'ru' ? 'en' : 'ru'
  const copy = async () => new Uint8Array(await readFile(new URL('../local/system-messages/' + path,import.meta.url)))
  test(file + ': combat → hunt → combat writes only active overrides and reverses the prior layer', {skip}, async () => {
    const d = new Directory()
    const original = await copy()
    d.folders.add('Scryde')
    d.files.set(path,original)
    const combat = {preset:'combat',events:[{id:27,message:{ru:'Срыв боя',en:'Combat interrupted'},
      screen:{position:4 as const,text:{ru:'Бой',en:'Combat'}}}],groups:[{group:'resources',screen:false}]} as const
    const hunt = {preset:'hunt',events:[{id:27,message:{ru:'Срыв охоты',en:'Hunt interrupted'},
      screen:{position:8 as const,text:{ru:'Охота',en:'Hunt'}}}],groups:[{group:'resources',color:'#112233'}]} as const
    const saved = editSystemMessages(editSystemMessages(fresh(),combat,true),hunt)
    const messages = new MessageClient(() => ({send:messageProcessor(),close() {}}))
    selectLanguage('game',language)
    await messages.check(d.root,true)
    for (const draft of [combat,hunt,combat]) {
      const set = current(editSystemMessages(saved,messagesFor(current(saved).systemMessages,draft.preset)))
      assert.equal(messages.change(set),'apply')
      const job = await messages.prepare(d.root,'apply',set)
      try { assert(await job.commit()) } finally { job.close() }
      await messages.check(d.root,true)
      assert.equal(messages.change(set),null)
      assert.deepEqual(messages.view?.applied,{systemMessages:{language,settings:draft}})
      const edited = messages.rows.get(27)!
      const own = draft.events[0]
      assert.equal(edited.message,own.message[language])
      assert.equal(edited.position,own.screen.position)
      assert.equal(edited.subMessage,own.screen.text[language])
      assert.equal(messages.rows.get(24)!.position,draft === combat ? 0 : 8)
      assert.equal(messages.rows.get(1299)!.position,draft === combat ? 2 : 0)
      assert.equal(messages.rows.get(129)!.position,draft === hunt ? 2 : 0)
      assert.equal(messages.rows.get(24)!.colorR,draft === hunt ? 17 : 255)
    }
    const clean = current(editSystemMessages(saved,{preset:'standard'}))
    assert.equal(messages.change(clean),'restore')
    const restore = await messages.prepare(d.root,'restore',clean)
    try { assert(await restore.commit()) } finally { restore.close() }
    assert.deepEqual(d.files.get(path),original)
    assert.deepEqual([...d.lookups].filter(k=>k.startsWith('Scryde/')),[path])
    assert.deepEqual(await copy(),original)
  })

  test(file + ': preview, prepare, apply, switch language and restore only the selected locale', {skip}, async () => {
    const d = new Directory()
    const original = await copy()
    d.folders.add('Scryde')
    d.files.set(path,original)
    let active = 0
    const messages = new MessageClient(() => {
      active++
      return {send:messageProcessor(),close:() => { active-- }}
    })
    selectLanguage('game',language)
    await messages.check(d.root,true)
    assert.equal(messages.issue,undefined)
    assert.equal(messages.rows.size,catalogue.length)
    assert.equal(messages.rows,messages.baseRows)
    assert.equal(messages.rows.get(27)?.position,0)
    assert.equal(messages.change(on),'apply')
    assert.equal(messages.change(dormant),null)
    assert(!messages.blocked(on))
    const cancelled = await messages.prepare(d.root,'apply',on)
    cancelled.close()
    assert.equal(active,0)
    assert(!d.commits.includes(path))
    const staged = await messages.prepare(d.root,'apply',on)
    await messages.verify(d.root)
    assert(await staged.commit())
    staged.close()
    await messages.check(d.root,false)
    assert(messages.applied)
    assert(messages.canRestore)
    assert.equal(messages.change(on),null)
    assert.equal(messages.change(off),'restore')
    assert.equal(messages.change(dormant),'restore')
    assert.equal(messages.change({...on,systemMessages:{preset:'minimal'}}),'apply')
    const otherText = {id:27,message:{[other]:'Text'}}
    assert.equal(messages.change({...on,systemMessages:{preset:'pvp',overrides:{pvp:{events:[otherText]}}}}),null)
    assert.equal(messages.change({...on,systemMessages:{preset:'standard'}}),'restore')
    assert.notEqual(messages.rows.get(27)?.position,0)
    assert.equal(messages.baseRows.get(27)?.position,0)
    selectLanguage('game',other)
    assert.equal(messages.rows.size,0)
    assert.equal(messages.baseRows.size,0)
    assert.equal(messages.view,undefined)
    assert.equal(messages.change(off),null)
    await messages.check(d.root,false)
    assert(!messages.applied)
    selectLanguage('game',language)
    await messages.check(d.root,false)
    assert(messages.applied)
    const restore = await messages.prepare(d.root,'restore',off)
    assert(await restore.commit())
    restore.close()
    await messages.check(d.root,true)
    assert(!messages.applied)
    assert.equal(messages.change(off),null)
    assert.deepEqual(d.files.get(path),original)
    assert.deepEqual([...d.lookups].filter(k=>k.startsWith('Scryde/')),[path])
    assert.equal(active,0)
  })

  test(file + ': refresh after another tab writes between confirmation and save', {skip}, async () => {
    const d = new Directory()
    d.folders.add('Scryde')
    d.files.set(path,await copy())
    selectLanguage('game',language)
    const messages = new MessageClient(() => ({send:messageProcessor(),close() {}}))
    await messages.check(d.root,true)
    const otherBytes = (await buildSystemMessages(await copy(),language,{preset:'minimal'})).bytes
    d.files.set(path,otherBytes)
    await assert.rejects(messages.verify(d.root))
    await assert.rejects(messages.prepare(d.root,'apply',on))
    assert(!d.commits.length)
    await messages.check(d.root,true)
    assert.equal(messages.issue,undefined)
    assert.equal(messages.rows,messages.baseRows)
    assert.notEqual(messages.baseRows.get(27)?.position,0)
    assert.equal(messages.change({...on,systemMessages:{preset:'minimal'}}),null)
    d.files.delete(path)
    await messages.verify(d.root,false)
  })
}
