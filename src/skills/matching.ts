import anchors from '../../assets/skills/anchors.json' with { type: 'json' }
import descriptions from '../../assets/skills/description-matches.json' with { type: 'json' }
import wiki from '../../assets/skills/scryde.json' with { type: 'json' }
import { label, signature, type Anchor } from './anchors.ts'
import { professionGraph } from './professions.ts'
import { category, groupBy, validRank, type Acquisition, type MatchEvidence } from './reference.ts'

type Claim = typeof wiki[number]
type Binding = Pick<Acquisition, 'skillId' | 'evidence' | 'candidates'>
const claimKey = (key: string, name: string, rank: number, min: number) => JSON.stringify([key,name,rank,min])
const learnKey = (key: string, rank: number, min: number) => key + ':' + rank + ':' + min
const ids = (entries: readonly Anchor[]) => [...new Set(entries.map(a => a.id))].sort((a,b) => a - b)

/** Wiki ordinary rows have no skill ID. Never parse the digits in an icon as an ID.
 * Even a unique candidate is evidence for discovery, not permission to patch a client. */
function resolver(reference: readonly Acquisition[]) {
  const hints = groupBy(reference.filter(a => a.method !== 'transfer'), a => learnKey(a.key, a.level, a.minLevel))
  const names = groupBy(anchors, a => signature(a.name, a.icon))
  const proofs = new Map(descriptions.map(d => [claimKey(d.key, d.name, d.level, d.minLevel), d.id]))
  if (proofs.size !== descriptions.length) throw new Error('Duplicate description evidence')
  const expertise = anchors.filter(a => a.id === 239)

  function match(row: Claim, level: number, minLevel: number): Binding {
    const { key, name, icon } = row
    const peers = hints.get(learnKey(key, level, minLevel)) ?? []
    const proofKey = claimKey(key, name, level, minLevel)
    const proof = proofs.get(proofKey)
    const grade = name === 'Expertise D' && peers.some(a => a.skillId === 239)
    const pool = grade ? expertise.filter(a => signature('', a.icon) === signature('', icon))
      : names.get(signature(name, icon)) ?? []
    const options = pool.filter(a => a.levels.includes(level))
    const candidates = Object.freeze(ids(options))
    const binding = (skillId: number | null, evidence: MatchEvidence) => ({ skillId, evidence, candidates })
    if (proof !== undefined) {
      if (!candidates.includes(proof)) throw new Error('Stale description evidence ' + proofKey)
      proofs.delete(proofKey)
      return binding(proof, 'description')
    }
    if (!candidates.length) return binding(null, 'unresolved')
    const standard = candidates.filter(id => peers.some(a => a.skillId === id))
    if (candidates.length === 1) return binding(candidates[0]!, standard.length ? 'cross-check' : 'unique')
    const typed = ids(options.filter(a => a.type === row.type && (row.range === null || a.range === row.range)))
    // The entire explicitly listed sequence may rule out a same-name, one-rank status.
    const series = typed.filter(id => row.ranks.every(([rank]) =>
      pool.some(a => a.id === id && a.levels.includes(rank!))))
    if (row.origin !== 'CUSTOM' && standard.length === 1) {
      if (typed.length && !typed.includes(standard[0]!)) return binding(null, 'incompatible')
      return binding(standard[0]!, 'cross-check')
    }
    if (typed.length === 1) return binding(typed[0]!, 'attributes')
    if (row.ranks.length > 1 && series.length === 1) return binding(series[0]!, 'series')
    return binding(null, 'ambiguous')
  }
  return { match, finish() {
    if (proofs.size) throw new Error('Unused description evidence: ' + proofs.keys().next().value)
  } }
}

export function scryde(reference: readonly Acquisition[]) {
  const graph = professionGraph('scryde')
  const { match, finish } = resolver(reference)
  const rows: Acquisition[] = []
  const seen = new Set<string>()
  for (const claim of wiki) {
    const { key, name, origin, replaces, removedAt, book } = claim
    const profession = graph.get(key)
    if (!profession || !label(name) || !claim.icon || !claim.ranks.length ||
      (origin !== null && origin !== 'CUSTOM' && origin !== 'MODIFIED') ||
      (removedAt !== null && (removedAt <= profession.tier || removedAt > 3)) ||
      (book !== null && !book.trim())) throw new Error('Invalid claim ' + key + '/' + name)
    const kind = category(claim.category)
    for (const tuple of claim.ranks) {
      const [level, minLevel] = tuple
      if (!level || !minLevel || tuple.length !== 2 || !validRank(level, minLevel))
        throw new Error('Invalid Scryde rank ' + key + '/' + name)
      const identity = claimKey(key, name, level, minLevel) + ':' + claim.icon
      if (seen.has(identity)) throw new Error('Duplicate Scryde claim ' + identity)
      seen.add(identity)
      rows.push(Object.freeze({ key, name, origin, replaces, removedAt, book, level, minLevel,
        method: book ? 'book' : 'wiki', category: kind, ...match(claim, level, minLevel) }))
    }
  }
  finish()
  return Object.freeze(rows)
}
