import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorkspace } from 'datelier/sdk'
import { readSkills, skillDatabase } from '../../src/skills/index.ts'
import { skillInputs } from '../../tools/skill-inputs.ts'
import { auditStatuses } from '../../tools/status-audit.ts'

test('Scryde X: RU/EN scrolls, season lessons, linked effects and exclusion audit on fixture files', async()=>{
  const input = skillInputs()
  const db = skillDatabase('scryde-x-2027')
  const books = db.season.filter(c=>c.itemId!==undefined)
  const localized = new Map([
    [37474,['Падающий Валун','Дикая Роза']],
    [37475,['Броня Листьев','Дикая Роза']],
    [37476,['Дробящая Стрела','Тектонический Рейнджер']],
  ])
  assert.deepEqual(new Set(books.map(c=>c.itemId)),new Set(localized.keys()))
  for (const path of ['itemname-e.dat','itemname-ru.dat']) {
    const bytes = (await input.load([path],'Scryde')).get(path)!
    const table = (await createWorkspace([{path,bytes}]).open(path)).select()
    for (const c of books) {
      const entries = table.filter(r=>r.id===c.itemId)
      assert.equal(entries.length,1)
      const book = entries[0]!
      assert.equal(book.name,'Forgotten Scroll - '+c.name)
      const description = book.description
      assert(description && typeof description==='object' && 'text' in description)
      const [name,profession] = localized.get(c.itemId!)!
      const expected = path==='itemname-ru.dat' ?
        ['"'+name+'"','Профессия: '+profession+'.','с '+c.minLevel+'-го уровня'] :
        ['"'+c.name+'"','Class: '+db.graph.get(c.key)!.name+'.','from level '+c.minLevel+'.']
      for (const text of expected) assert(description.text.includes(text),path+' '+text)
    }
  }
  const rows = await readSkills(await input.load(['skillgrp.dat','skillname-e.dat','skillname-ru.dat'],'Scryde'))
  for (const a of db.acquisitions.filter(a=>a.evidence==='client-book'||a.evidence==='season-level')) {
    const primary = rows.filter(r=>r.id===a.skillId && !r.enchanted)
    assert.deepEqual(primary.map(r=>[r.nameEn,r.level]),[[a.name,a.level]])
  }
  const {issues,branches,records} = auditStatuses(db,rows)
  assert.deepEqual(issues,[])
  assert.equal(branches.length,38)
  assert.equal(records.length,1726)
  assert.equal(records.filter(r=>r.exclusion || r.review).length,82)
  assert.deepEqual(records.find(r=>r.id===93995)?.sourceClasses,['wild-rose'])
  assert.deepEqual(records.find(r=>r.id===93996)?.sourceClasses,['wild-rose'])
  assert.deepEqual(records.find(r=>r.id===93132)?.sourceClasses.toSorted(),['92','tectonic-ranger'])
  assert.deepEqual(records.find(r=>r.id===93866)?.learned,[])
  assert.equal(Object.keys(await input.verify()).length,5)
})
