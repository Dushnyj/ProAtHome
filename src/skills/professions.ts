import classic from '../../assets/skills/professions.json' with { type: 'json' }

export type Profile = 'high-five' | 'scryde' | 'scryde-x-2027'
const races = ['human','elf','dark-elf','orc','dwarf','kamael'] as const
export interface Profession {
  readonly key: string
  readonly classId: number | null
  readonly name: string
  readonly race: typeof races[number]
  readonly tier: number
  readonly minLevel: number
  readonly parents: readonly string[]
  readonly wiki: string | null
  readonly subclassOnly: boolean
  /** A string-table index is NOT a class ID. */
  readonly systemString: number | null
}

const additions = [
  { key: 'armor-breaker', name: 'Armor Breaker', race: 'dwarf', tier: 2, parents: ['54'], systemString: 305 },
  { key: 'tectonic-ranger', name: 'Tectonic Ranger', race: 'dwarf', tier: 3, parents: ['armor-breaker'], systemString: 1190 },
  { key: 'elven-druid', name: 'Elven Druid', race: 'elf', tier: 1, parents: ['25'], systemString: 306 },
  { key: 'earth-keeper', name: 'Earth Keeper', race: 'elf', tier: 2, parents: ['elven-druid'], systemString: 307 },
  { key: 'wild-rose', name: 'Wild Rose', race: 'elf', tier: 3, parents: ['earth-keeper'], systemString: 1191 },
]

function buildGraph(seasonal: boolean) {
  const professions = new Map<string, Profession>()
  const rows = [
    ...classic.map(p => ({ ...p, systemString: null })),
    ...(seasonal ? additions.map(p => ({ ...p, classId: null, wiki: null, subclassOnly: false })) : []),
  ]
  for (const p of rows) {
    const race = races.find(r => r === p.race)
    const minLevel = [1,20,40,76][p.tier]
    if (!race || !minLevel || !p.key || !p.name || professions.has(p.key) ||
      (p.classId !== null && (String(p.classId) !== p.key || !p.wiki?.endsWith('-' + p.key))) ||
      (p.tier === 0) !== (p.parents.length === 0) || new Set(p.parents).size !== p.parents.length)
      throw new Error('Invalid profession: ' + p.key)
    professions.set(p.key, Object.freeze({ ...p, race, minLevel, parents: Object.freeze([...p.parents]) }))
  }
  for (const p of professions.values()) for (const parent of p.parents) {
    const prev = professions.get(parent)
    // Strictly increasing tiers also exclude cycles.
    if (!prev || prev.tier + 1 !== p.tier || prev.race !== p.race) throw new Error('Invalid predecessor: ' + p.key)
  }
  function paths(key: string): string[][] {
    const p = professions.get(key)
    if (!p) throw new RangeError('Unknown profession: ' + key)
    return p.parents.length ? p.parents.flatMap(k => paths(k).map(path => [...path, key])) : [[key]]
  }
  /** Without a specified Kamael path only the common part is certain. */
  function lineage(key: string, via?: string) {
    const routes = paths(key).filter(path => via === undefined || path.includes(via))
    if (!routes.length) throw new RangeError('Invalid profession path: ' + via)
    return routes[0]!.filter(k => routes.every(path => path.includes(k)))
  }
  return Object.freeze({
    all: Object.freeze([...professions.values()]),
    get: (key: string) => professions.get(key), paths, lineage,
    children: (key: string) => [...professions.values()].filter(p => p.parents.includes(key)),
  })
}

const standard = buildGraph(false)
const season = buildGraph(true)
export function professionGraph(profile: Profile) {
  switch (profile) {
    case 'high-five': case 'scryde': return standard
    case 'scryde-x-2027': return season
    default: throw new RangeError('Unknown profile: ' + profile)
  }
}
