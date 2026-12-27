import assert from 'node:assert/strict'
import test from 'node:test'
import { current, editSkillIcons, exportSet, fresh, importSet } from '../src/sets/index.ts'
import { parseSkillIcons, skillIconDefaults, skillIconLimits } from '../src/skill-icons/settings.ts'
import { batchGroups, commitBatch, type BatchGroup } from '../tools/studio/icon-batch.ts'
import type { IconCard, IconRank } from '../tools/studio/icon-catalogue.ts'
import { replacements } from '../tools/studio/icon-choices.ts'
import { plainDesign } from '../tools/studio/icon-raster.ts'

const image = (n:number, side = 32) => Buffer.alloc(side*side*4,n).toString('base64')
const art = [0,1,2,3].map(n => Buffer.alloc(32*32*4,n)).concat(Buffer.alloc(64*64*4,4))
const rank = (level:number, icon:number, panel:number|null = null, owner = '88'):IconRank =>
  ({level,base:level >= 101 ? 2 : 0,icon,panel,owners:[owner],installedIcon:3})
const skill = (id:number, ranks:IconRank[]):IconCard => ({
  id,ranks,card:null,nameRu:'Умение',nameEn:'Skill',categories:[],casts:[],classes:[],possible:[],related:[],branch:'',
})
const first = skill(1086,[rank(1,0,2),rank(2,0),rank(101,1,2),rank(102,1)])
const second = skill(1087,[rank(1,0)])
const data = {cards:[first,second],art,triggers:[]}
const change = (group:BatchGroup) => ({
  group,artwork:{image:image(9,group.card.card === null ? 32 : 64),design:{...group.design,frame:'line' as const}},
})

test('batch scopes stay on the selected IDs and keep rank variants, other channels and recipes', () => {
  const design = {...plainDesign(image(6)),text:'HP'}
  const settings = parseSkillIcons({skills:[
    {id:1086,field:'icon',levels:[2,101],image:image(5),design,allowShared:false},
    {id:1086,field:'icon_panel',levels:[1],image:image(7),allowShared:false},
    {id:1087,field:'icon',levels:[1],image:image(8),allowShared:false},
  ],talents:[]})
  const groups = batchGroups(data,settings,[first,first],'icon','normal')
  assert.deepEqual(groups.map(g => [...g.levels]),[[1],[2]])
  assert.equal(groups[0]!.before,image(0)) // installedIcon is not a new base
  assert.equal(groups[1]!.before,image(5))
  assert.deepEqual(groups[1]!.design,design)
  const next = commitBatch(settings,groups.map(change),false)
  const lookup = replacements(next)
  const at = (i:number) => lookup.get(first,first.ranks[i]!,'icon')
  assert.equal(at(0)?.design?.base,image(0))
  assert.deepEqual(at(1)?.design,{...design,frame:'line'})
  assert.deepEqual(at(2)?.design,design)
  assert.equal(at(2)?.image,image(5))
  assert.equal(at(3),undefined)
  assert.equal(lookup.get(first,first.ranks[0]!,'icon_panel')?.image,image(7))
  assert.equal(lookup.get(second,second.ranks[0]!,'icon')?.image,image(8))
  assert.equal(batchGroups(data,next,[first],'icon_panel','normal')[0]!.design.base,image(7))
  const enchanted = batchGroups(data,next,[first],'icon','enchanted')
  assert.deepEqual(enchanted.map(g => [...g.levels]),[[101],[102]])
  assert.equal(enchanted[1]!.before,image(1))
  assert.deepEqual(settings.skills[0]!.levels,[2,101])
  const lib = editSkillIcons(fresh(),next,true)
  assert.equal(current(lib).history.length,1)
  assert.deepEqual(current(importSet(fresh(),exportSet(current(lib)))).skillIcons,next)
})

test('equal pixels at different texture paths remain distinct even under one old rule', () => {
  const identical = {...data,art:[art[0]!,art[0]!]}
  const settings = {skills:[{id:1086,field:'icon' as const,levels:[1,2,101,102],image:image(6),allowShared:false}],talents:[]}
  for (const input of [skillIconDefaults,settings]) {
    const groups = batchGroups(identical,input,[first],'icon','all')
    assert.deepEqual(groups.map(g => [...g.levels]),[[1,2],[101,102]])
  }
})

test('one preview per distinct design, even when two opaque fills look identical', () => {
  const settings = parseSkillIcons({skills:[1,2,101].map(level => ({
    id:first.id,field:'icon',levels:[level],image:image(7),allowShared:false,
    design:{...plainDesign(image(level === 101 ? 2 : 1)),opacity:100},
  })),talents:[]})
  const groups = batchGroups(data,settings,[first,second],'icon','all')
  assert.deepEqual(groups.map(g => [g.card.id,[...g.levels]]),[[1086,[1,2]],[1086,[101]],[1086,[102]],[1087,[1]]])
  assert.equal(groups[0]!.design.base,image(1))
  assert.equal(groups[1]!.design.base,image(2))
})

test('shared consent considers the union of selected levels, never unrelated skill IDs', () => {
  const shared = skill(123,[rank(1,1),rank(101,2,null,'89')])
  const groups = batchGroups(data,skillIconDefaults,[shared],'icon','all')
  assert.ok(groups.every(g => g.shared))
  assert.deepEqual(groups[0]!.owners,['88','89'])
  assert.throws(() => commitBatch(skillIconDefaults,groups.map(change),false),/123/)
  const split = ['normal','enchanted'].flatMap(range =>
    batchGroups(data,skillIconDefaults,[shared],'icon',range as 'normal'|'enchanted'))
  assert.ok(split.every(g => !g.shared))
  assert.throws(() => commitBatch(skillIconDefaults,split.map(change),false),/123/)
  assert.ok(commitBatch(skillIconDefaults,groups.map(change),true).skills.every(r => r.allowShared))
  assert.throws(() => commitBatch(skillIconDefaults,[change(groups[0]!),change(groups[0]!)],true),/123/)
})

test('one 64px texture for linked talent cards, independently of the granted skill', () => {
  const talent = (card:number):IconCard => ({...skill(1086,[rank(1,4)]),card,related:[40,56]})
  const a = talent(40), b = talent(56)
  const settings = parseSkillIcons({skills:[],talents:[{cardId:56,image:image(5,64),allowShared:true}]})
  const groups = batchGroups(data,settings,[first,a,b],'icon','all')
  assert.equal(groups.length,3)
  const last = groups[2]!
  assert.ok(last.shared)
  assert.equal(last.design.base,image(5,64))
  assert.throws(() => commitBatch(settings,groups.map(change),false),/1086/)
  const next = commitBatch(settings,groups.map(change),true)
  assert.equal(next.talents.length,1)
  assert.equal(next.talents[0]!.cardId,40)
  assert.equal(replacements(next).get(b,b.ranks[0]!,'icon')?.image,image(9,64))
  assert.equal(next.skills.length,2)
  assert.throws(() => batchGroups(data,settings,[a],'icon_panel','all'),/1086/)
  assert.throws(() => batchGroups(data,settings,[a],'icon','enchanted'),/1086/)
})

test('missing targets, missing pixels, malformed input or exceeded limits cannot partially commit', () => {
  assert.throws(() => batchGroups(data,skillIconDefaults,[first,second],'icon_panel','all'),/1087/)
  assert.throws(() => batchGroups(data,skillIconDefaults,[first,second],'icon','enchanted'),/1087/)
  assert.throws(() => batchGroups({...data,art:art.slice(0,1)},skillIconDefaults,[first],'icon','all'),/1086/)
  const groups = batchGroups(data,skillIconDefaults,[first],'icon','all')
  assert.equal(commitBatch(skillIconDefaults,[],false),skillIconDefaults)
  assert.throws(() => commitBatch(skillIconDefaults,[change(groups[0]!),{group:groups[1]!,artwork:{image:'corrupt'}}],true))
  const many = Array.from({length:skillIconLimits.skills+1},(_,i) => skill(i+1,[rank(1,0)]))
  assert.throws(() => commitBatch(skillIconDefaults,batchGroups(data,skillIconDefaults,many,'icon','all').map(change),false),/1024/)
  assert.throws(() => commitBatch(skillIconDefaults,batchGroups(data,skillIconDefaults,many.slice(0,800),'icon','all')
    .map(change),false),/7 МиБ/)
  assert.equal(skillIconDefaults.skills.length,0)
})
