import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { strFromU8, unzipSync } from 'fflate'
import type { IconCard, TriggerCard } from '../tools/studio/icon-catalogue.ts'
import { graph } from '../tools/studio/icon-labels.ts'
import { filterTriggers, initialFilter } from '../tools/studio/trigger-selection.ts'
import { inBranch } from '../tools/studio/icon-branches.ts'

test('offline trigger cards preserve actual textures, class unions, ranks and linked native effects', () => {
  const zip = unzipSync(readFileSync('assets/skills/catalogue.bin'))
  const {cards,triggers,lengths}:{cards:IconCard[];triggers:TriggerCard[];lengths:number[]} =
    JSON.parse(strFromU8(zip['catalogue.json']!))
  const buffs = triggers.filter(t=>t.category==='buff')
  assert.equal(new Set(triggers.map(t=>t.id)).size,475)
  assert.equal(buffs.length,281)
  assert.equal(buffs.filter(t=>['98','112'].some(key=>inBranch(key,t.classes))).length,49)
  for (const card of buffs) for (const rank of card.ranks) {
    assert.equal(rank.type,rank.liveType)
    assert.equal(lengths[rank.icon],32*32*4,'missing image: ' + card.id)
  }
  const card = (id:number) => triggers.find(t=>t.id===id)!
  const icons = new Map(cards.filter(c=>c.card===null).map(c=>[c.id,c]))
  const branch = (key:string,tab:'buff'|'native',query='') =>
    filterTriggers(triggers,{...initialFilter(tab),jobs:[key],query},new Set()).map(c=>c.id)
  for (const job of graph.all.filter(p=>p.tier===3)) {
    for (const id of branch(job.key,'buff')) {
      const icon = icons.get(id)!
      assert(icon.classes.includes(job.key),job.key+':'+id)
      assert.deepEqual(new Set(card(id).possible),new Set(icon.possible))
      assert.deepEqual(card(id).ranks.map(r=>[r.level,r.icon]),icon.ranks.map(r=>[r.level,r.icon]))
    }
  }
  assert.deepEqual(branch('wild-rose','buff'),[1040,1068,93861,93862,93863])
  assert.deepEqual(branch('wild-rose','native'),[93866,93997])
  assert.deepEqual(branch('wild-rose','native','#93865'),[93866])
  assert.deepEqual(branch('tectonic-ranger','buff'),[93889,93890])
  assert.deepEqual(branch('tectonic-ranger','native'),[93132,93900,93905])
  assert.deepEqual(card(93866).possible,[])
  assert.deepEqual(card(93866).sourceClasses,['wild-rose'])
  assert.deepEqual(icons.get(93864)?.classes,['wild-rose'])
  assert.deepEqual(icons.get(93864)?.possible,[])
  assert.deepEqual(branch('wild-rose','buff','#93864'),[])
  assert.equal(card(1204).classes.length,4)
  assert.equal(card(1086).ranks.length,62)
  assert.equal(card(1086).ranks.find(r=>r.level===201)?.base,2)
  assert.deepEqual(card(1542).produces,[6059])
  assert.equal(card(6059).category,'native')
  assert.equal(card(6059).ranks[0]!.liveType,4)
  for (let id=92975;id<=92980;id++) for (const r of card(id).ranks) {
    assert.equal(lengths[r.icon],0,'an ambiguous UTX export must not be assigned implicitly')
    assert.deepEqual(r.variants?.map(v=>v.path.split('.')[0]!.toLowerCase()).sort(),['new_skill','skill'])
    assert(r.variants!.every(v=>lengths[v.icon]===32*32*4))
  }
  assert.equal(card(176),undefined)
})
