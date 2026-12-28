import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogue } from '../src/system-messages/catalogue.ts'
import { presetNames } from '../src/system-messages/profiles.ts'
import { buildPreview, example, editEvent, positions, translated } from '../src/studio/message-preview.ts'

test('live, stock and proposed values never borrow one another’s changed fields', () => {
  const base = new Map([[27, { message:'My chat', colorR:16, colorG:20, colorB:25, position:0 }]])
  const live = new Map([[27, { message:'Applied', colorR:1, colorG:2, colorB:3, position:3,
    subMessage:'Custom', duration:5, speed:1 }]])
  const all = buildPreview('en',{ preset:'standard', events:[{id:27,screen:{position:5}}] },live,base)
  const row = all.get(27)!
  assert.equal(row.current?.chat, 'Applied')
  assert.equal(row.current?.screen?.text, 'Custom')
  assert.equal(row.current?.color,'#010203')
  assert.equal(row.standard.screen,undefined)
  assert.equal(row.result.chat,'My chat')
  assert.equal(row.result.color,'#101419')
  assert.deepEqual(row.result.screen,{position:5,duration:1,speed:0,text:'Cast interrupted'})
  assert.equal(all.get(139)?.current,undefined)
  assert.equal(all.get(139)?.result.screen?.position,7)
})

test('localized chat edits can be cleared independently, native screens can be suppressed', () => {
  const first = editEvent({preset:'pvp'},139,{ message:{ru:'$c1: $s2',en:'$s2 / $c1'},screen:false })
  const next = editEvent(first,139,{message:translated(first.events![0]!.message,'ru','')})
  assert.deepEqual(next.events,[{id:139,message:{en:'$s2 / $c1'},screen:false}])
  assert.equal(buildPreview('ru',next).get(139)?.result.screen,undefined)
  assert.equal(buildPreview('en',next).get(139)?.result.chat,'$s2 / $c1')
  assert.deepEqual(editEvent(next,139,null),{preset:'pvp'})
})

test('all profiles have renderable examples in both languages and valid screen anchors', () => {
  assert.deepEqual(positions,[1,2,3,4,5,6,7,8])
  for (const preset of presetNames) for (const lang of ['ru','en'] as const) {
    const rows = buildPreview(lang,{preset})
    assert.equal(rows.size,catalogue.filter(e=>e.editable).length)
    for (const {entry,result} of rows.values()) {
      assert.doesNotMatch(example(entry,result.chat),/\$[sc]\d/)
      if (!result.screen) continue
      assert(positions.includes(result.screen.position))
      assert.doesNotMatch(example(entry,result.screen.text),/\$[sc]\d/)
    }
  }
})

test('switching a configured notification off keeps both translations and its anchor for later', () => {
  const screen = {text:{ru:'Отмена',en:'Canceled'},position:4 as const,enabled:false}
  const off = editEvent({preset:'pvp'},27,{screen})
  const on = editEvent(off,27,{screen:{...screen,enabled:true}})
  for (const lang of ['ru','en'] as const) {
    assert.equal(buildPreview(lang,off).get(27)?.result.screen,undefined)
    const restored = buildPreview(lang,on).get(27)?.result.screen
    assert.equal(restored?.text,screen.text[lang])
    assert.equal(restored?.position,4)
  }
})
