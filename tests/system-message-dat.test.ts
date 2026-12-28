import assert from 'node:assert/strict'
import test from 'node:test'
import type { Cells } from 'datelier/sdk'
import { buildSystemMessages, planMessages, reversePlan } from '../src/system-messages/dat.ts'
import { generateMessages } from '../src/system-messages/presets.ts'
import { messageById } from '../src/system-messages/catalogue.ts'

function original(id: number, lang: 'ru' | 'en' = 'ru'): Cells {
  const { original, native, color, type, group } = messageById(id)!
  const rgb = parseInt(color.slice(1),16)
  return {
    id, message: original[lang], messageMode: lang === 'ru' ? 'u' : 'a', type, group,
    position: native?.position ?? 0, speed: native?.speed ?? 0, duration: native?.duration ?? 0,
    subMessage: native?.[lang] ?? '', subMessageMode: native && lang === 'ru' ? 'u' : 'a',
    colorR: rgb >> 16, colorG: (rgb >> 8) & 255, colorB: rgb & 255, opacity:255,
    itemSound: 'Foreign.Sound', sysMsgRef: 'Ref', head:0, unk11:0,
  }
}

const event = { preset: 'standard', events: [{id:27, short:true, color:'#FFAADD', screen:true}] } as const
const rules = generateMessages('ru', event)
test('only changed cells are included once per ID; RU and EN string modes are independent', () => {
  const row = original(27)
  const changes = planMessages([row], 'ru', rules)
  assert.deepEqual(changes, [{ id:27, values:{colorR:255,colorG:170,colorB:221,message:'Каст прерван',
    position:2,duration:1,subMessage:'Каст прерван',subMessageMode:'u'} }])
  const installed = { ...row, ...changes[0]!.values }
  assert.deepEqual(planMessages([installed], 'ru', rules), [])
  assert.deepEqual(row, original(27))
  const en = planMessages([original(27,'en')], 'en', generateMessages('en',event))[0]!
  assert.equal(en.values.subMessage, 'Cast interrupted')
  assert.equal(en.values.subMessageMode, undefined)
  const custom = generateMessages('en', { preset:'standard',events:[{id:27,message:{en:'Срыв'}}] })
  assert.equal(planMessages([original(27,'en')], 'en', custom)[0]?.values.messageMode,'u')
})

test('incompatible targets fail the complete plan, including foreign colors and localized text', () => {
  const row = original(27)
  for (const bad of [{group:2}, {type:'popup'}, {message:'different'}, {colorR:42}, {position:7}, {subMessage:'exists'}])
    assert.throws(() => planMessages([{...row,...bad}], 'ru', rules), /27/)
  assert.throws(() => planMessages([], 'ru', rules), /27/)
  assert.throws(() => planMessages([row,row], 'ru', rules), /27/)
  assert.throws(() => planMessages([row], 'en', generateMessages('en',event)), /27/)
  const screenOnly = generateMessages('ru',{preset:'standard',events:[{id:27,screen:true}]})
  assert.deepEqual(planMessages([{...row,colorR:12}], 'ru', screenOnly)[0]?.values.colorR, undefined)
})

test('explicitly disabling a native result changes position only; disabling a dormant one is a no-op', () => {
  const off = generateMessages('ru',{preset:'standard',events:[{id:139,screen:false},{id:27,screen:false}]})
  assert.deepEqual(planMessages([original(139), original(27)], 'ru', off), [{id:139, values:{position:0}}])
})

test('three-way reversal preserves unrelated edits and refuses partial changes to a component', () => {
  const base = original(27)
  const mod = { ...base, ...planMessages([base],'ru',rules)[0]!.values }
  const external = { ...mod, opacity:210, itemSound:'Other.Sound', message:base.message! }
  const reverse = reversePlan([base], [mod], [external, original(36)])
  assert.deepEqual({ ...external, ...reverse[0]?.values }, { ...base, opacity:210, itemSound:'Other.Sound' })
  assert.deepEqual(reversePlan([base],[mod],[base]), [])
  for (const patch of [{ colorR:1 }, { subMessage:'unrelated' }, { message:'external' }, {type:'popup'}])
    assert.throws(() => reversePlan([base],[mod],[{...mod,...patch}]), /27/)
  assert.throws(() => reversePlan([base],[{...mod, head:1}],[mod]))
  assert.throws(() => reversePlan([base],[mod],[]))
})

test('never produce a DAT from truncated input even when the profile is empty', async () => {
  await assert.rejects(buildSystemMessages(Uint8Array.of(1,2,3),'ru',{preset:'standard'}))
})
