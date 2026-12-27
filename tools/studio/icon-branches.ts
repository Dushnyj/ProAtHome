import type { Profession } from '../../src/skills/professions.ts'
import { graph, jobAliases, jobs, normalized } from './icon-labels.ts'

export type Race = Profession['race']
export const raceKey = (race:Race) => 'race:' + race

// The catalogue indexes final classes. Earlier nodes select the union of
// their branches, not the skills learned at that exact character level.
const descendants = new Map<string,Set<string>>()
for (const job of jobs) {
  for (const path of graph.paths(job.key)) {
    for (const key of [raceKey(job.race),...path]) {
      const set = descendants.get(key) ?? new Set<string>()
      set.add(job.key)
      descendants.set(key,set)
    }
  }
}

export function inBranch(key:string, classes:readonly string[]) {
  if (!key) return true
  const leaves = descendants.get(key)
  return !!leaves && classes.some(k => leaves.has(k))
}

const compact = (s:string) => normalized(s).replace(/[\s'’.-]+/g,'')
const matches = (p:Profession,q:string) => compact(p.name).includes(q) || compact(jobAliases[p.key] ?? '').includes(q)

// Enumerate edges, not unique nodes: Inspector connects to both Kamael
// starting classes. All four columns share the same underlying filter keys.
export const trees = graph.all.filter(p => p.tier === 0).map(root => ({
  root,
  branches:graph.children(root.key).map(first => ({
    first,
    pairs:graph.children(first.key).flatMap(second =>
      graph.children(second.key).map(third => ({second,third}))),
  })),
}))

export function visibleTrees(race:Race, query:string) {
  const q = compact(query)
  if (!q) return trees.filter(t => t.root.race === race)
  return trees.map(({root,branches}) => ({
    root,
    branches:branches.map(({first,pairs}) => ({
      first, pairs:matches(root,q) || matches(first,q) ? pairs :
        pairs.filter(({second,third}) => matches(second,q) || matches(third,q)),
    })).filter(b => b.pairs.length),
  })).filter(tree => tree.branches.length)
}
