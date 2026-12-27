import { openUtx, type Pixels } from 'utx-engine'
import type { SkillDatabase, TalentSlot } from '../skills/index.ts'

const filename = 'ScrydeIcon.utx'
const size = 64

export interface TalentIconChange {
  readonly cardId: number
  readonly image: Pixels
  /** Includes a single common card used by multiple profession trees. */
  readonly allowShared?: boolean
}

export interface TalentIconImpact {
  readonly path: string
  readonly cardIds: readonly number[]
  readonly classKeys: readonly string[]
  readonly skillIds: readonly number[]
  readonly slots: readonly TalentSlot[]
  readonly shared: boolean
}

/** The talent window reads a fixed export, not the icon string in skillgrp.
 * A common slot appears only once in the catalog but serves every II/III pair. */
export function talentIconImpact(db: SkillDatabase, cardId: number): TalentIconImpact {
  const tree = db.talents
  const card = tree?.slots.find(s => s.cardId === cardId)
  if (!tree || !card) throw new RangeError('Unknown talent card in ' + db.profile + ': ' + cardId)
  const slots = tree.forIcon(card.icon)
  const cardIds = [...new Set(slots.map(s => s.cardId))]
  const skillIds = [...new Set(slots.flatMap(s => s.grants.flatMap(g => g ? [g.skillId] : [])))]
  const classKeys = db.graph.all.filter(p => tree.forClass(p.key).some(s => s.icon.toLowerCase() === card.icon.toLowerCase()))
    .map(p => p.key)
  const shared = cardIds.length > 1 || classKeys.filter(k => db.graph.get(k)!.tier === 3).length > 1
  return { path: 'Talent_Window.' + card.icon, cardIds, classKeys, skillIds, slots, shared }
}

function same(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((byte, i) => byte === b[i])
}

export function buildTalentIcons(db: SkillDatabase, input: Uint8Array, changes: readonly TalentIconChange[]) {
  const plan = new Map<string, { impact: TalentIconImpact; image: Pixels }>()
  const seen = new Set<number>()
  for (const { cardId, image, allowShared } of changes) {
    if (seen.has(cardId)) throw new Error('Duplicate talent card: ' + cardId)
    seen.add(cardId)
    const impact = talentIconImpact(db, cardId)
    if (impact.shared && allowShared !== true)
      throw new Error('Shared talent texture ' + impact.path + ': ' + impact.cardIds.join(', '))
    if (image.width !== size || image.height !== size || !(image.rgba instanceof Uint8Array) ||
      image.rgba.length !== size * size * 4) throw new Error('Expected 64x64 RGBA for ' + impact.path)
    const key = impact.path.toLowerCase()
    const previous = plan.get(key)
    if (previous && !same(previous.image.rgba, image.rgba))
      throw new Error('Conflicting talent images: ' + impact.path)
    plan.set(key, { impact, image })
  }
  if (!plan.size) return { bytes: new Uint8Array(input), changes: [] }
  const source = openUtx(filename, input)
  const edits = [...plan.values()].map(({ impact, image }) => {
    const info = source.texture(impact.path)
    if (!info.editable || info.format !== 'RGBA8' || info.width !== size || info.height !== size)
      throw new Error('Incompatible talent texture: ' + info.path)
    return { path: info.path, image }
  })
  // UTX Engine verifies non-overlapping writes, the encoded levels and the global byte
  // difference count. Here additionally constrain that plan to the selected exports.
  const result = source.build(edits)
  const changed = new Set(result.changes.map(mip => mip.path.toLowerCase()))
  if (result.paletteChanges.length || [...changed].some(path => !plan.has(path)))
    throw new Error('Unexpected non-talent change in ' + filename)
  const output = openUtx(filename, result.bytes)
  for (const { path, image } of edits) {
    if (!same(output.pixels(path).rgba, image.rgba)) throw new Error('Talent pixels differ: ' + path)
    for (let level = 1; level < source.texture(path).levels.length; level++) output.pixels(path, level)
  }
  return { bytes: result.bytes, changes: [...changed].map(key => plan.get(key)!.impact) }
}
