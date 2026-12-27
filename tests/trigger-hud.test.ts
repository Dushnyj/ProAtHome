import test from 'node:test'
import assert from 'node:assert/strict'
import type { TriggerCard } from '../tools/studio/icon-catalogue.ts'
import { hudEffects, themeEffects } from '../tools/studio/trigger-hud-model.ts'

test('theme scenes project only enabled status and primary-icon edits, never inactive drafts',()=>{
  const rule = {id:1086,field:'icon',levels:[2],allowShared:false,image:'example'} as const
  const base = {triggers:[{id:1204}],skillIcons:{skills:[rule,{...rule,field:'icon_panel' as const}],talents:[]},
    skillIconsEnabled:false,triggersEnabled:false}
  assert.deepEqual(themeEffects(base),{choices:[],icons:[],needed:false})
  assert.deepEqual(themeEffects({...base,skillIconsEnabled:true}),{choices:[],icons:[rule],needed:true})
  assert.deepEqual(themeEffects({...base,triggersEnabled:true}),{choices:base.triggers,icons:[],needed:true})
  assert.deepEqual(themeEffects({...base,triggersEnabled:true,skillIconsEnabled:true}),{choices:base.triggers,icons:[rule],needed:true})
})

function card(id:number, native = false, art = id): TriggerCard {
  const type = native ? 4 : 1
  const ranks = [1,2,101].map(level=>({level,base:level===101 ? 2 : 0,owners:[],icon:art,panel:null,type,liveType:type}))
  return {id,card:null,nameRu:'',nameEn:'Example',categories:[],casts:[],classes:[],possible:[],
    ranks,related:[],branch:'',category:native?'native':'buff',seasonalClasses:[],talentCards:[],produces:[],triggeredBy:[]}
}

test('one effect per ID, source and proc stay distinct even with identical names and art',()=>{
  const source = card(1542), proc = card(6059,true,1542)
  source.produces = [6059]
  const hud = hudEffects([source,proc,card(93748),card(93747,true)], [{id:1542,levels:[101]}],{focus:1542,level:101})
  assert.deepEqual(hud.live[0]?.map(s=>s.id),[1542])
  assert.deepEqual(hud.live.at(-1)?.map(s=>s.id),[6059])
  assert.deepEqual(hud.result.at(-1)?.map(s=>s.id),[6059,1542])
  assert.equal(hud.result.at(-1)?.at(-1)?.rank.level,101)
})

test('the preview compares exactly the same rank, using the game DAT rather than the backup for live',()=>{
  const haste = card(1086)
  haste.ranks[0]!.liveType = 4
  const choice = [{id:1086,levels:[101]}]
  const base = hudEffects([haste],choice,{focus:1086,level:1})
  assert.equal(base.live.at(-1)?.[0]?.id,1086)
  assert.equal(base.result[0]?.[0]?.id,1086)
  assert.equal(hudEffects([haste],choice,{focus:1086,level:101}).live[0]?.[0]?.id,1086)
  assert.equal(hudEffects([haste],choice,{focus:1086,level:101}).result.at(-1)?.[0]?.id,1086)
})

test('large sets never hide the focused rank or overrun the strip, even during demonstration',()=>{
  const cards = Array.from({length:50},(_,i)=>card(i+1))
  const set = cards.map(c=>({id:c.id}))
  for (let frame=0;frame<6;frame++) {
    const hud = hudEffects(cards,set,{focus:30,level:2,frame,columns:6})
    for (const rows of [hud.live,hud.result]) {
      assert(rows.every(row=>row.length<=6))
      const ids = rows.flatMap(row=>row.map(s=>s.id))
      assert.equal(new Set(ids).size,ids.length)
      assert(ids.includes(30))
    }
    assert(hud.result.at(-1)?.some(s=>s.id===30))
  }
})

test('custom artwork selects a representative rank without widening a partial trigger choice',()=>{
  const haste = card(1086), opts = {focus:1086,edited:(_:TriggerCard,r:TriggerCard['ranks'][number])=>r.level===2}
  const full = hudEffects([haste],[{id:1086}],opts)
  assert.equal(full.result.at(-1)?.[0]?.rank.level,2)
  const limited = hudEffects([haste],[{id:1086,levels:[101]}],opts)
  assert.equal(limited.result.at(-1)?.[0]?.rank.level,101)
  assert.equal(limited.stock[0]?.[0]?.rank.level,101)
  const inspect = hudEffects([haste],[{id:1086,levels:[101]}],{...opts,level:1})
  assert.equal(inspect.result[0]?.[0]?.rank.level,1)
  assert.equal(inspect.result.at(-1)?.length,0)
})

test('a stock context effect cannot duplicate the same ID in a modified native catalogue',()=>{
  const song = card(264,true)
  const frame = hudEffects([song],[],{focus:song.id,context:[song]})
  assert.deepEqual(frame.live.map(r=>r.map(s=>s.id)),[[],[],[],[],[264]])
})

test('each illustrative step changes the sample without expiring the inspected effect',()=>{
  const entries = [card(1086),card(1204),card(1040),card(1068),card(5426,true),card(5573,true)]
  for (const focus of [1086,5573]) {
    const scenes = new Set<string>()
    for (let frame=0;frame<6;frame++) {
      const {result} = hudEffects(entries,[{id:1086}],{focus,frame})
      assert(result.flat().some(s=>s.id===focus))
      scenes.add(result.flat().map(s=>s.id).join(','))
    }
    assert.equal(scenes.size,6)
  }
})
