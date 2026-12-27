import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inBranch, raceKey, trees, visibleTrees } from '../tools/studio/icon-branches.ts'
import { graph, jobName, jobs } from '../tools/studio/icon-labels.ts'

test('the class picker represents every complete route, including both Kamael paths', () => {
  const paths = trees.flatMap(({root,branches}) => branches.flatMap(({first,pairs}) =>
    pairs.map(({second,third}) => [root.key,first.key,second.key,third.key])))
  assert.deepEqual(paths.map(p => p.join('/')).sort(),
    jobs.flatMap(p => graph.paths(p.key).map(path => path.join('/'))).sort())
  assert.equal(new Set(paths.flat()).size,108)
  assert.equal(jobs.length,38)
  assert.equal(paths.filter(p => p.at(-1) === '136').length,2)
  for (const p of jobs) {
    assert.equal(jobName(p.key),p.name)
    assert.ok(inBranch(raceKey(p.race),[p.key]))
    assert.ok(inBranch(p.key,[p.key]))
  }
})

test('filters unite branches, retain unassigned skills under All, and do not infer other owners', () => {
  assert.deepEqual(jobs.filter(j => inBranch('1',[j.key])).map(j => j.name),['Duelist','Dreadnought'])
  assert.ok(inBranch('125',['136']))
  assert.ok(inBranch('126',['136']))
  assert.ok(inBranch('54',['tectonic-ranger']))
  assert.ok(inBranch('elven-druid',['wild-rose']))
  assert.ok(inBranch('',[]))
  assert.ok(!inBranch('88',['89']))
  assert.ok(!inBranch('race:human',[]))
})

test('search spans races and preserves the context of earlier classes and legacy names', () => {
  const find = (q:string) => visibleTrees('orc',q).flatMap(t => t.branches.flatMap(b => b.pairs.map(p => p.third.name)))
  assert.deepEqual(find('Cleric'),['Cardinal','Hierophant'])
  assert.deepEqual(find('апостол'),['Hierophant'])
  assert.deepEqual(find('wildrose'),['Wild Rose'])
  assert.deepEqual(find('Inspector'),['Judicator','Judicator'])
  assert.deepEqual(find('no such class'),[])
})
