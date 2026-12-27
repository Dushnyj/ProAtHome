import assert from 'node:assert/strict'
import test from 'node:test'
import type { TriggerCard } from '../tools/studio/icon-catalogue.ts'
import { addTriggers, filterTriggers, initialFilter, rangeFor, rankSet, selectionRange } from '../tools/studio/trigger-selection.ts'

function card(id:number,nameEn:string,classes:string[],levels:number[],patch:Partial<TriggerCard>={}):TriggerCard {
  return { id,nameEn,nameRu:'',classes,category:'buff',card:null,categories:['BUFF'],casts:['magic'],
    possible:classes,branch:'',related:[],seasonalClasses:[],talentCards:[],produces:[],triggeredBy:[],
    ranks:levels.map(level=>({level,base:level>100?2:0,owners:classes,icon:0,panel:null,type:1,liveType:1})),...patch }
}
const wind = card(1204,'Wind Walk',['97','98','105','112'],[1,2,101,102,201,202],{nameRu:'Лёгкая походка'})
const haste = card(1086,'Haste',['98'],[1,2,101])
const skill = card(1542,'Counter Critical',['98'],[1],{produces:[6059]})
const proc = card(6059,'Counter Critical',[],[1],{category:'native',triggeredBy:[1542]})
const seasonal = card(93748,'Counter Critical',['98'],[1],{seasonalClasses:['98']})
const catalogue = [wind,haste,skill,proc,seasonal]

test('Trigger class filters are a union of IDs. Selection survives hidden jobs and bilingual searches.',()=>{
  const marked = new Set([1086,1204])
  const filter = initialFilter()
  const ids = () => filterTriggers(catalogue,filter,marked).map(c=>c.id)
  filter.jobs = ['97','98']
  assert.deepEqual(ids(),[1204,1086,1542,93748])
  filter.jobs = ['97']
  assert.deepEqual(ids(),[1204])
  filter.query = 'легкая'
  assert.deepEqual(ids(),[1204])
  filter.query = 'haste'
  assert.deepEqual(ids(),[])
  filter.jobs = []
  assert.deepEqual(ids(),[1086])
  filter.query = '#1204'
  assert.deepEqual(ids(),[1204])
  filter.query = 'Counter Critical'
  assert.deepEqual(ids(),[1542,93748])
  filter.flags.add('seasonal')
  assert.deepEqual(ids(),[93748])
  Object.assign(filter,initialFilter('native'))
  assert.deepEqual(ids(),[6059])
  Object.assign(filter,initialFilter('selected'))
  assert.deepEqual(ids(),[1204,1086])
})

test('Selection ranges stay in visible order; batch add skips existing scopes, duplicate IDs and reference-only effects',()=>{
  const ids = catalogue.map(c=>c.id)
  assert.deepEqual(selectionRange(ids,1542,1204),[1204,1086,1542])
  assert.deepEqual(selectionRange(ids,22,1204),[1204])
  const subset = [{id:1086,levels:[2]}]
  const scope = [haste,wind,skill,wind,proc]
  assert.deepEqual(addTriggers(subset,scope,false),[...subset,{id:1542,levels:[1]}])
  assert.deepEqual(addTriggers(subset,scope,true),[...subset,
    {id:1204,levels:[1,2,101,102,201,202],allowShared:true},{id:1542,levels:[1]}])
  assert.deepEqual(subset,[{id:1086,levels:[2]}])
})

test('Preview labels are not physical DAT ranks; base levels and enchant paths never overlap',()=>{
  assert.deepEqual(rangeFor(wind,'ordinary'),[1,2])
  assert.deepEqual(rangeFor(wind,'enchanted'),[101,102,201,202])
  assert.deepEqual(rangeFor(wind,'route:1'),[101,102])
  assert.deepEqual(rangeFor(wind,'route:2'),[201,202])
  assert.deepEqual(rangeFor(wind,'route:0'),[1,2])
  assert.deepEqual([...rankSet(wind,{id:1204})],rangeFor(wind,'all'))
  assert.deepEqual([...rankSet(wind,{id:1204,levels:[2,101]})],[2,101])
})
