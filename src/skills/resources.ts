import { openUtx, type PaletteLink, type TextureInfo, type UtxPackage } from 'utx-engine'
import { fold, parseReference, referenceIndex, type Resolution } from '../catalog/links.ts'
import type { ClientSkill } from './client.ts'

export interface TalentIconUse {
  readonly slot: string
  readonly icon: string
  readonly skillId: number | null
}

type Origin = { field: 'icon' | 'icon_panel'; skill: ClientSkill } | { field: 'talent'; talent: TalentIconUse }
type Use = Origin & { reference: string }

export interface IconTexture {
  readonly file: string
  readonly path: string
  readonly info: TextureInfo
  readonly issue?: string
}

type Match = Resolution<IconTexture>
export type IconLink = Use & { match: Match }

function* references(rows: readonly ClientSkill[], talents: readonly TalentIconUse[]): Generator<Use> {
  const present = (s: string) => !!s.trim() && fold(s.trim()) !== 'none'
  for (const skill of rows) {
    if (present(skill.icon)) yield { field: 'icon', skill, reference: skill.icon }
    if (present(skill.iconPanel)) yield { field: 'icon_panel', skill, reference: skill.iconPanel }
    // enchant_icon is not an Unreal object reference.
  }
  for (const talent of talents) {
    if (!/^TalentIcon_\d+$/i.test(talent.icon)) throw new Error('Invalid talent icon: ' + talent.icon)
    yield { field: 'talent', talent, reference: 'ScrydeIcon.Talent_Window.' + talent.icon }
  }
}

/** Package names for matching against an existing selection, never filesystem paths. */
export function requiredPackages(rows: readonly ClientSkill[], talents: readonly TalentIconUse[] = []) {
  const result = new Set<string>()
  for (const { reference } of references(rows, talents)) {
    const ref = parseReference(reference)
    if (ref) result.add(ref.name + '.utx')
  }
  return [...result].sort()
}

function packages(files: ReadonlyMap<string, Uint8Array>) {
  const snapshots = new Map<string, UtxPackage>()
  const groups = new Map<string, string[]>()
  const errors = new Map<string, string>()
  function externalPalette({ packageName, path }: PaletteLink) {
    const paths = groups.get(fold(packageName) + '.utx')
    const owner = paths?.length === 1 ? snapshots.get(paths[0]!) : undefined
    if (!owner) return
    const matches = owner.palettes.filter(p => fold(p.path) === fold(path))
    return matches.length === 1 ? { owner, palette: matches[0]! } : undefined
  }

  for (const [file, bytes] of files) {
    if (!/\.utx$/i.test(file)) continue
    const name = file.split(/[\\/]/).at(-1)!
    const key = fold(name)
    groups.set(key, [...(groups.get(key) ?? []), file])
    try {
      snapshots.set(file, openUtx(name, bytes, {
        resolvePalette(link) {
          const match = externalPalette(link)
          return match?.owner.paletteColors(match.palette)
        },
      }))
    } catch (error) {
      errors.set(file, error instanceof Error ? error.message : String(error))
    }
  }

  const talents: IconTexture[] = []
  const sources = [...groups].flatMap(([name, paths]) => paths.map(file => {
    const textures = (snapshots.get(file)?.textures ?? []).map((info): IconTexture => {
      const row = { path: info.path, info, file }
      if (info.palette && 'external' in info.palette && !externalPalette(info.palette.external)) {
        const { packageName, path } = info.palette.external
        return { ...row, issue: 'External palette: ' + packageName + '.' + path }
      }
      return row
    })
    if (name === 'scrydeicon.utx') talents.push(...textures.filter(t => /^Talent_Window\.TalentIcon_\d+$/i.test(t.path)))
    return { name, path: file, textures, issue: errors.get(file) }
  }))
  return { resolve: referenceIndex(sources), snapshots, errors, talents }
}

function append(map: Map<IconTexture, IconLink[]>, texture: IconTexture, link: IconLink) {
  const uses = map.get(texture)
  if (uses) uses.push(link)
  else map.set(texture, [link])
}

const skillId = (link: IconLink) => link.field === 'talent' ? link.talent.skillId : link.skill.id
const isShared = (uses: IconLink[]) => new Set(uses.map(skillId).filter(id => id !== null)).size > 1

function slotStats(links: readonly IconLink[], field: Origin['field']) {
  const targets = new Map<IconTexture, IconLink[]>()
  const unique = new Set<string>()
  let references = 0, unresolved = 0
  for (const link of links) {
    if (link.field !== field) continue
    references++
    unique.add(fold(link.reference))
    if (link.match.target) append(targets, link.match.target, link)
    else unresolved++
  }
  return {
    references, unresolved, uniqueReferences: unique.size, textures: targets.size,
    sharedTextures: [...targets.values()].filter(isShared).length,
  }
}

/** One reverse edge per consuming slot, but decode each physical object only once.
 * Possible uses are never promoted to confirmed ones, even for equal-looking candidates. */
export function indexResources(rows: readonly ClientSkill[], files: ReadonlyMap<string, Uint8Array>,
  talents: readonly TalentIconUse[] = []) {
  const { resolve, snapshots, errors, talents: talentTextures } = packages(files)
  const unique = new Map<string, { reference: string; match: Match }>()
  const links: IconLink[] = []
  const reverse = new Map<IconTexture, IconLink[]>(), possible = new Map<IconTexture, IconLink[]>()
  for (const use of references(rows, talents)) {
    const key = fold(use.reference)
    const match = unique.get(key)?.match ?? resolve(use.reference)
    if (!unique.has(key)) unique.set(key, { reference: use.reference, match })
    const link = { ...use, match }
    links.push(link)
    if (match.target) append(reverse, match.target, link)
    else for (const candidate of match.candidates) append(possible, candidate, link)
  }

  const textures = [...reverse.keys()]
  const shared = textures.filter(texture => isShared(reverse.get(texture)!))
  function audit() {
    const statuses: Record<Match['status'], number> = {
      exact: 0, unique: 0, ambiguous: 0, missing: 0, invalid: 0, unavailable: 0,
    }
    const unresolved = []
    for (const { reference, match } of unique.values()) {
      statuses[match.status]++
      if (!match.target) unresolved.push({
        reference, reason: match.reason, packages: match.packages,
        candidates: match.candidates.map(t => ({ file: t.file, path: t.path })),
      })
    }
    const decodeErrors = []
    let decoded = 0, decodedLevels = 0
    // Include unassigned talent art and candidates as inventory, without selecting a winner.
    const inventory = new Set([...textures, ...possible.keys(), ...talentTextures])
    for (const texture of inventory) {
      const { file, path, info } = texture
      try {
        const pkg = snapshots.get(file)!
        for (const [level, mip] of info.levels.entries()) {
          const image = pkg.pixels(path, level)
          if (image.width !== mip.width || image.height !== mip.height ||
            image.rgba.length !== mip.width * mip.height * 4) throw new Error('Invalid mip ' + level)
          decodedLevels++
        }
        decoded++
      } catch (error) {
        decodeErrors.push({ path: file + ':' + path, message: error instanceof Error ? error.message : String(error) })
      }
    }
    return {
      references: links.length, uniqueReferences: unique.size, statuses,
      fields: {
        icon: slotStats(links, 'icon'),
        icon_panel: slotStats(links, 'icon_panel'),
        talent: slotStats(links, 'talent'),
      },
      textures: textures.length, sharedTextures: shared.length, talentTextures: talentTextures.length,
      inventory: inventory.size, decoded, decodedLevels, decodeErrors, unresolved,
      packageErrors: [...errors].map(([file, message]) => ({ file, message })),
    }
  }
  return {
    links, textures, shared, talentTextures, resolve, audit,
    pixels: (texture: IconTexture) => snapshots.get(texture.file)!.pixels(texture.path),
    uses: (texture: IconTexture): readonly IconLink[] => reverse.get(texture) ?? [],
    possibleUses: (texture: IconTexture): readonly IconLink[] => possible.get(texture) ?? [],
  }
}
