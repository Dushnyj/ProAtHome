import type { ClientSkill } from './client.ts'
import wiki from '../../assets/skills/scryde.json' with { type: 'json' }

/** Normalization for discovery only. Never use a translated label as the catalog's primary key. */
export const label = (name: string) => name.toLowerCase().replace(/[’‘]/g, "'")
  .replace(/[\ue000-\uf8ff]/g, '').replace(/\s+/gu, ' ').trim()

export interface Anchor {
  id: number
  name: string
  icon: string
  type: number
  range: number
  levels: number[]
}

export function signature(name: string, icon: string) {
  return label(name) + '\0' + icon.split('.').at(-1)!.toLowerCase()
}

/** Reproducible, text-free apart from names: the candidate universe of the reference build.
 * A user's replacement UTX must not change which classes own a skill. */
export function extractAnchors(skills: readonly ClientSkill[]): Anchor[] {
  const wanted = new Set(wiki.map(x => signature(x.name, x.icon)))
  const out = new Map<string, Anchor>()
  for (const s of skills) {
    if (s.enchanted) continue
    for (const name of new Set([label(s.nameEn), label(s.nameRu)])) {
      if (!name || (!wanted.has(signature(name, s.icon)) && s.id !== 239)) continue
      const key = JSON.stringify([s.id, name, s.icon, s.iconType, s.castRange])
      let group = out.get(key)
      if (!group) {
        group = { id: s.id, name, icon: s.icon, type: s.iconType, range: s.castRange, levels: [] }
        out.set(key, group)
      }
      group.levels.push(s.level)
    }
  }
  for (const a of out.values()) a.levels.sort((x, y) => x - y)
  return [...out.values()].sort((a, b) => a.id - b.id || a.levels[0]! - b.levels[0]! ||
    (a.name < b.name ? -1 : a.name === b.name ? 0 : 1))
}
