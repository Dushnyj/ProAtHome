// Offline probe only. No user-supplied paths, installer or way to relax the
// normal catalogue policy from a set. Every variant starts from the same DAT.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createWorkspace } from 'datelier/sdk'
import { datFile, labels } from '../src/skill-icons/names.ts'
import { readSkills, skillDatabase, type ClientSkill } from '../src/skills/index.ts'
import { groupBy } from '../src/skills/reference.ts'
import { writeSkillGroup, type DatTriggerChange } from '../src/skills/skillgrp.ts'
import { planTriggers, triggerCatalogue, type TriggerEntry } from '../src/triggers/index.ts'
import { skillInputs } from './skill-inputs.ts'

const sourceHash = '3f5d2903993fd766eaf8f06a9fa6ad255e3ad26b2360d82d41bf7bb725894d86'
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const profile = 'scryde-x-2027'

// Independently pin normal ranks and 30-rank enchant routes, not just totals.
const controls = [
  {id:1086,name:'Haste',type:1,category:'buff',normal:2,routes:2},
  {id:1204,name:'Wind Walk',type:1,category:'buff',normal:2,routes:2},
  {id:4,name:'Dash',type:0,category:'buff',normal:2,routes:0},
  {id:1542,name:'Counter Critical',type:1,category:'buff',normal:1,routes:0},
] as const
const experimental = [
  {id:176,name:'Frenzy',type:0,category:'custom',normal:3,routes:0},
  {id:264,name:'Song of Earth',type:3,category:'song',normal:1,routes:1},
  {id:271,name:'Dance of the Warrior',type:3,category:'song',normal:1,routes:1},
] as const

export function diagnosticPlans(rows: readonly ClientSkill[]) {
  const db = skillDatabase(profile)
  const catalogue = triggerCatalogue(db,rows)
  const byId = new Map(catalogue.map(e => [e.id,e]))
  function expected(probe: (typeof controls | typeof experimental)[number]): DatTriggerChange[] {
    const {id,name,type,category,normal,routes} = probe
    const entry = byId.get(id)
    const message = 'Unexpected diagnostic family: ' + id
    assert(entry && entry.nameEn === name && entry.category === category,message)
    assert.equal(entry.levels.length,normal + 30 * routes,message)
    return entry.levels.map((r,i) => {
      const enchanted = i >= normal
      const level = enchanted ? 100 * (1 + Math.floor((i-normal)/30)) + (i-normal)%30 + 1 : i + 1
      assert(r.id === id && r.level === level && r.enchanted === enchanted &&
        (!enchanted || r.enchantSkillLevel === normal) && !r.isDebuff && r.operateType === 1 &&
        r.isMagic === type,message + ':' + level)
      return {id,level,field:'is_magic',before:type,after:4}
    })
  }
  const baseline = controls.flatMap(expected)
  const basic = planTriggers(db,rows,controls.map(({id}) => ({id,allowShared:true}))).flatMap(p=>p.changes)
  assert.deepEqual(basic,baseline)
  const extended = [...basic,...experimental.flatMap(expected)]
  return {catalogue,basic,extended}
}

async function verifyDiff(original: Uint8Array, output: Uint8Array, expected: readonly DatTriggerChange[]) {
  const path = 'result/' + datFile
  const sdk = createWorkspace([{path:datFile,bytes:original},{path,bytes:output}])
  const changes = await sdk.compare(datFile,path)
  const pending = new Map(expected.map(c => [c.id + ':' + c.level,c]))
  assert.equal(pending.size,expected.length)
  assert.equal(changes.length,expected.length)
  for (const {before,after,fields} of changes) {
    assert(before && after)
    const key = String(before.skill_id) + ':' + before.skill_level
    const plan = pending.get(key)
    assert(plan && pending.delete(key),'Unexpected DAT row: ' + key)
    assert.deepEqual(fields,['is_magic'],key)
    assert.equal(before.is_magic,plan.before,key)
    assert.equal(after.is_magic,plan.after,key)
    assert.equal(after.skill_id,plan.id,key)
    assert.equal(after.skill_level,plan.level,key)
  }
  assert.equal(pending.size,0)
}

function summary(entries: readonly TriggerEntry[]) {
  return entries.map(({levels,...e}) => ({
    ...e, normal:levels.filter(r=>!r.enchanted).map(r=>r.level),
    enchants:levels.filter(r=>r.enchanted).map(r=>[r.level,r.enchantSkillLevel]),
    types:[...new Set(levels.map(r=>r.isMagic))],
  }))
}

async function main() {
  const root = resolve(import.meta.dirname,'..')
  assert.equal(await realpath('.'),root,'Run from ProAtHome')
  const inputs = skillInputs()
  const tables = await inputs.load([datFile,...labels],'Scryde')
  const source = tables.get(datFile)!
  assert.equal(hash(source),sourceHash,'Unknown diagnostic baseline')
  const rows = await readSkills(tables)
  const {catalogue,basic,extended} = diagnosticPlans(rows)
  const parent = join(root,'test-results')
  await mkdir(parent,{recursive:true})
  assert.equal(await realpath(parent),parent)
  const dir = await mkdtemp(join(parent,'triggers-'))
  const save = async (name:string, bytes:Uint8Array) => {
    const target = join(dir,name,'Scryde')
    await mkdir(target,{recursive:true})
    assert.equal(await realpath(target),target)
    const file = join(target,datFile)
    await writeFile(file,bytes,{flag:'wx'})
    const disk = await readFile(file)
    assert(disk.equals(bytes),'Write verification failed: ' + name)
    return disk
  }
  const original = await save('original',source)
  const variants = []
  for (const [name,plan] of [['basic',basic],['extended',extended]] as const) {
    const result = await save(name,await writeSkillGroup(original,plan))
    await verifyDiff(original,result,plan)
    const ids = new Set(plan.map(c=>c.id))
    const ordinary = rows.filter(r=>ids.has(r.id) && !r.enchanted).length
    const variant = { name,sha256:hash(result),ids:[...ids],ordinary,enchanted:plan.length-ordinary,
      verifiedCells:plan.length,changes:plan }
    variants.push(variant)
    console.log(name,plan.length,variant.sha256)
  }
  assert.equal(hash(original),sourceHash)
  const checked = await inputs.verify()
  const counts = Object.fromEntries([...groupBy(catalogue,e=>e.category)].map(([key,entries])=>[key,entries.length]))
  const report = {profile,inputs:checked,rows:rows.length,skillIds:new Set(rows.map(r=>r.id)).size,
    counts,eligibleRanks:catalogue.filter(e=>e.category==='buff').reduce((n,e)=>n+e.levels.length,0),
    variants}
  await writeFile(join(dir,'catalogue.json'),JSON.stringify(summary(catalogue),null,2),{flag:'wx'})
  await writeFile(join(dir,'README.txt'),[
    'Scryde · Проверка строки триггеров. Это полные версии Scryde/skillgrp.dat, не дополнения.',
    'Исходная копия (original), SHA-256: ' + sourceHash,
    'Сравнивайте на отдельной копии этой версии клиента. Сохраните собственный DAT до замены.',
    'Не накладывайте на другую версию или свои замены иконок. Используйте один вариант за раз при закрытой игре.',
    'basic: Haste, Wind Walk, Dash, Counter Critical (1542). Проверить обычный и заточенный бафф.',
    'extended: дополнительно Frenzy, Song of Earth, Dance of the Warrior. Для Frenzy проверьте настройки дебаффов.',
    'Отметьте ряд, дубли, таймер, обновление, снятие, поведение у сопартийца. Для Counter Critical отличайте эффект 6059.',
    'Сопоставьте с original в тех же условиях. По окончании верните сохранённый собственный файл.',
    'Проверены данные DAT; результат в игре требует отдельной проверки.',
  ].join('\r\n'),{flag:'wx'})
  await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2),{flag:'wx'})
  console.log(dir)
}

if (import.meta.main) await main()
