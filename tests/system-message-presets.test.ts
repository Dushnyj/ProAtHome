import assert from 'node:assert/strict'
import test from 'node:test'
import { catalogue, topics, messageById } from '../src/system-messages/catalogue.ts'
import { generateMessages, parseSettings, presetNames } from '../src/system-messages/presets.ts'

test('audited event families keep separate identities and unsupported IDs are read-only', () => {
  assert.equal(catalogue.length, 268)
  assert.equal(new Set(catalogue.map(x => x.id)).size, 268)
  assert.equal(topics.length, 30)
  assert.equal(catalogue.filter(x => x.style).length, 120)
  assert.equal(catalogue.filter(x => x.short).length, 62)
  assert.equal(catalogue.filter(x => x.suggestion).length, 53)
  assert.equal(catalogue.filter(x => x.native).length, 33)
  assert.equal(catalogue.filter(x => x.editable).length, 127)
  assert.equal(messageById(36)?.original.en, messageById(37)?.original.en)
  assert.equal(messageById(1575)?.editable, false)
  assert.equal(messageById(139)?.native?.ru, '$s2 неудачно')
  assert.equal(messageById(2345)?.suggestion?.en, 'You killed $c1')
})

const previous = ['standard','classic','moon','minimal','pvp','olympiad','pve','support','quiet'] as const
test('stored presets from older sets retain their original effects but are not offered as new choices', () => {
  const counts = [
    [0,0,0,0], [40,0,0,40], [106,62,6,106], [26,62,2,74], [62,35,10,62],
    [64,36,14,64], [55,29,10,55], [40,29,7,40], [19,11,0,19],
  ]
  for (const [i,preset] of previous.entries()) {
    for (const lang of ['ru','en'] as const) {
      const rules = generateMessages(lang, { preset })
      assert.deepEqual([rules.filter(r => r.color).length, rules.filter(r => r.message).length,
        rules.filter(r => r.screen).length, rules.length], counts[i], preset)
      assert.equal(new Set(rules.map(r => r.id)).size, rules.length)
      for (const rule of rules) assert.equal(messageById(rule.id)?.native, undefined)
    }
  }
})

test('all built-in translations keep the arguments of their own locale, including manual-only messages', () => {
  for (const entry of catalogue) {
    if (!entry.editable) continue
    for (const lang of ['ru','en'] as const) {
      const tokens = (s: string) => (s.match(/\$\w+/g) ?? []).sort()
      const expected = tokens(entry.original[lang])
      for (const text of [entry.short, entry.suggestion]) {
        if (text) assert.deepEqual(tokens(text[lang]),expected,lang + ' #' + entry.id)
      }
    }
  }
  const active = new Set(previous.flatMap(preset =>
    generateMessages('en',{preset}).filter(x=>x.screen).map(x=>x.id)))
  assert.deepEqual(catalogue.filter(e=>e.suggestion && !active.has(e.id)).map(e=>e.id),
    [22,50,110,111,242,283,284,287,323,357,749,1299,1435,1493,1503,1504,1505,1913,1914,2016,2050,2156,2303,2304,2305,2408])
})

test('four choices have distinct game behaviour, not just different colors', () => {
  assert.deepEqual(presetNames,['standard','compact','combat','hunt'])
  for (const lang of ['ru','en'] as const) {
    assert.deepEqual(generateMessages(lang,{preset:'standard'}),[])
    const compact = generateMessages(lang,{preset:'compact'})
    assert(compact.every(r=>r.screen === undefined))
    assert(compact.filter(r=>r.message).length >= 60)
    for (const {id,message} of compact) {
      if (message) assert(message.length < messageById(id)!.original[lang].length,lang+' #'+id+' not shorter')
    }
    const combat = generateMessages(lang,{preset:'combat'})
    const hunt = generateMessages(lang,{preset:'hunt'})
    const hud = (rules:typeof combat) => rules.filter(r=>r.screen).map(r=>r.id)
    assert(hud(combat).includes(2429) && hud(combat).includes(27) && !hud(combat).includes(129))
    assert(hud(hunt).includes(129) && hud(hunt).includes(531) && !hud(hunt).includes(27))
    for (const id of [283,284,287,1493,1503,1504,1505,2050,2408]) {
      assert(hud(combat).includes(id) && !hud(hunt).includes(id))
    }
    for (const rules of [combat,hunt]) {
      const auto = rules.find(r=>r.id===1435)?.screen
      assert(auto && auto.text.includes('$s1') && !/заряд|shot/i.test(auto.text))
    }
    for (const id of [22,36,37,44,48,50,95,1066]) {
      assert(!hud(hunt).includes(id) && !hud(combat).includes(id))
    }
    for (const rules of [compact,combat,hunt]) {
      assert.deepEqual(rules.filter(r=>messageById(r.id)?.native).map(r=>r.id),
        rules===combat ? [139,1595,6519] : rules===hunt ? [612,1597] : [])
      for (const {id,color,message,screen} of rules) {
        const entry = messageById(id)!
        assert(entry.editable)
        if (color) assert.match(color,/^#[0-9A-F]{6}$/)
        if (screen) assert(entry.suggestion || entry.native)
        const slots = (text:string) => (text.match(/\$[cs]\d+/g) ?? []).sort()
        const expected = slots(entry.original[lang])
        if (message) assert.deepEqual(slots(message),expected,lang+' #'+id)
        if (screen) assert.deepEqual(slots(screen.text),id===139 ? ['$s2'] : expected,lang+' #'+id)
        parseSettings({preset:'standard',events:[{id,...(message && {message:{[lang]:message}}),
          ...(screen && {screen:{...screen,text:{[lang]:screen.text}}})}]})
      }
    }
    assert.deepEqual([27,1299,111,6519,110,2303].map(id=>{
      const notice = combat.find(r=>r.id===id)?.screen
      return notice && notice.position
    }),[5,2,4,4,8,8])
  }
})

test('partial HUD changes inherit the active preset, including language, timing and position', () => {
  for (const lang of ['ru','en'] as const) {
    const from = (preset:'combat'|'hunt') => generateMessages(lang,{preset}).find(r=>r.id===24)!.screen
    const combat = from('combat'), hunt = from('hunt')
    assert(combat && hunt)
    assert.notEqual(combat.position,hunt.position)
    assert.notEqual(combat.duration,hunt.duration)
    const rows = generateMessages(lang,{preset:'hunt',events:[{id:24,screen:{position:4}}]})
    assert.deepEqual(rows.find(r=>r.id===24)?.screen,{...hunt,position:4})
  }
})

test('group then event overrides, localized texts, and the five opt-in notifications', () => {
  const settings = { preset: 'moon', groups: [{ group: 'resources', color: '#123456' }],
    events: [{ id: 24, color: '#987654', screen: false, message: { ru: 'Недостаточно маны' } },
      { id: 139, screen: { position: 5, duration: 3, speed: 1 } }, { id: 22, screen: true }] } as const
  const ru = generateMessages('ru', settings)
  const en = generateMessages('en', settings)
  assert.equal(ru.find(r => r.id === 23)?.color, '#123456')
  assert.deepEqual(ru.find(r => r.id === 24), { id: 24, color:'#987654', message:'Недостаточно маны', screen:false })
  assert.equal(en.find(r => r.id === 24)?.message, 'Low MP')
  assert.deepEqual(ru.find(r => r.id === 139)?.screen, { position:5, duration:3, speed:1, text:'$s2 неудачно' })
  assert.equal(ru.find(r => r.id === 22)?.screen !== undefined, true)
  assert.deepEqual(generateMessages('ru', { preset:'standard', events:[{id:27,message:{en:'Interrupted'}}] }), [])
  assert.deepEqual(generateMessages('ru', {preset:'moon'}).filter(x=>x.screen).map(x=>x.id), [23,24,27,140,610,3256])
  const grouped = { preset:'moon', groups:[{group:'resources', screen:false}],
    events:[{id:24,screen:{text:{ru:'Мана'}}}] } as const
  assert.equal(generateMessages('en',grouped).find(r=>r.id===24)?.screen,false)
  assert.deepEqual(generateMessages('ru',grouped).find(r=>r.id===24)?.screen,
    {position:6, duration:1, speed:0, text:'Мана'})
})

test('reject unsafe settings rather than dropping fields or mutating another locale', () => {
  const invalid = [
    {id: 1575}, {id: 9999}, {id: 27, color:'#abc'}, {id:27, group:1}, {id:27, message:{ru:' '}},
    {id:27, screen:{position:9}}, {id:27, screen:{duration:1.5}}, {id:27, screen:{duration:0}},
    {id:27, screen:{speed:11}}, {id:27, screen:{text:{en:'bad\0'}}},
    {id:27, message:{en:'Oops $s1'}}, {id:139, message:{ru:'Пропал $c1'}},
    {id:139, message:{ru:'$c1 $s2 $s2'}}, {id:139, screen:{text:{ru:'$s1'}}},
    {id:139, screen:{text:{ru:'$s2 $s2'}}}, {id:27, message:{en:'$ s1'}},
    {id:27, message:{ru:'$1s'}}, {id:27, message:{ru:'a'.repeat(1000)}},
  ]
  for (const event of invalid) assert.throws(() => parseSettings({preset:'pvp', events:[event]}), JSON.stringify(event))
  for (const input of [{preset:'toString'}, {preset:'pve',file:'foo.dat'},
    {preset:'pve',events:[{id:27,screen:true},{id:27,screen:false}]}, {preset:'moon', groups:[{group:'other'}]}])
    assert.throws(() => parseSettings(input))
  assert.throws(() => generateMessages('de' as 'ru', {preset:'moon'}))
})
