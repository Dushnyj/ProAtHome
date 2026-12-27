import assert from 'node:assert/strict'
import { createWorkspace } from 'datelier/sdk'
import { skillInputs } from './skill-inputs.ts'
import anchors from '../assets/skills/anchors.json' with { type: 'json' }
import { extractAnchors } from '../src/skills/anchors.ts'
import { compatibleClaim } from '../src/skills/season.ts'
import { groupBy } from '../src/skills/reference.ts'
import { bindSkills, indexResources, readSkills, requiredPackages, skillDatabase } from '../src/skills/index.ts'

const count = <T>(a: readonly T[], key: (v: T) => string) =>
  Object.fromEntries([...groupBy(a, key)].map(([name, values]) => [name, values.length]))
const distinct = <T>(a: readonly T[]) => new Set(a).size
const profiles = ['high-five','scryde','scryde-x-2027'] as const

export async function auditSkills() {
  const inputs = skillInputs()
  const files = await inputs.load(['skillgrp.dat','skillname-ru.dat','skillname-e.dat','mobskillanimgrp.dat',
    'sysstring-e.dat','sysstring-ru.dat'], 'Scryde')
  const rows = await readSkills(files)
  assert(rows.every(r => r.nameRu && r.nameEn), 'Missing RU or EN skill labels')
  const x = skillDatabase('scryde-x-2027')
  for (const path of ['sysstring-e.dat', 'sysstring-ru.dat']) {
    const doc = await createWorkspace([{ path, bytes: files.get(path)! }]).open(path)
    const strings = new Map(doc.select().map(row => [row.id, row.text]))
    for (const p of x.graph.all) if (p.systemString !== null)
      assert.equal(strings.get(p.systemString), p.name, path + ': ' + p.key)
  }

  const profileStats = profiles.map(profile => {
    const db = skillDatabase(profile)
    const lib = bindSkills(db, rows)
    const { acquisitions, graph, talents } = db
    for (const p of graph.all) {
      const view = db.forClass(p.key)
      assert(view.rows.every(row => row.removedAt === null || row.removedAt > p.tier))
      if (p.tier === 3) for (const a of view.rows) if (a.skillId !== null)
        assert(db.owners(a.skillId, a.level).includes(p.key))
    }
    const grants = talents?.slots.flatMap(s => s.grants).filter(g => g !== null) ?? []
    const selected = acquisitions.filter(a => a.skillId !== null)
    return {
      profile, professions: graph.all.length, finals: graph.all.filter(p => p.tier === 3).length,
      entries: acquisitions.length, byMethod: count(acquisitions, a => a.method),
      byOrigin: count(acquisitions, a => a.origin ?? 'unmarked'), byEvidence: count(acquisitions, a => a.evidence),
      byCategory: count(acquisitions, a => a.category ?? 'unmarked'),
      assigned: selected.length, ids: distinct(selected.map(a => a.skillId)),
      pairs: distinct(selected.map(a => a.skillId + ':' + a.level)),
      unassigned: acquisitions.length - selected.length,
      conflicts: lib.conflicts, effects: lib.effects.links.length, effectConflicts: lib.effects.conflicts,
      talentSlots: talents?.slots.length ?? 0, talentCards: distinct(talents?.slots.map(s => s.cardId) ?? []),
      talentIds: distinct(grants.map(g => g.skillId)), talentRanks: distinct(grants.map(g => g.skillId + ':' + g.level)),
    }
  })
  const bound = bindSkills(x, rows)
  const seasonal = x.season.filter(s => s.source === 'new-class' || s.source === 'all-classes')
  const invalidSeason = seasonal.flatMap(claim => claim.candidates.filter(id => {
    const first = bound.family(id)?.ordinary[0]
    return !first || !compatibleClaim(claim, first)
  }))
  const packages = requiredPackages(rows, bound.talentIcons)
  const resources = indexResources(rows, await inputs.load(packages, 'SysTextures'), bound.talentIcons)
  for (const link of resources.links) {
    if (link.match.target) assert(resources.uses(link.match.target).includes(link))
    else for (const texture of link.match.candidates) assert(resources.possibleUses(texture).includes(link))
  }
  assert(resources.talentTextures.every(t => t.info.width === 64 && t.info.height === 64 && t.info.format === 'RGBA8'))
  const utx = resources.audit()
  const hashes = await inputs.verify()
  const issues = {
    unassigned: x.acquisitions.filter(s => s.skillId === null),
    disputedLevels: x.season.filter(s => s.levelStatus === 'conflict' || s.levelStatus === 'unlisted'),
    laterRanks: x.season.filter(s => s.levelStatus === 'later-rank'),
    unknownSeasonSkills: seasonal.filter(s => !s.candidates.length),
    missingBase: [...groupBy(bound.unlinkedEnchantments, x => x.id)].map(([id, rr]) => ({
      id, count: rr.length, baseLevels: [...new Set(rr.map(r => r.enchantSkillLevel))],
    })),
  }
  return {
    hashes, profileStats, packages, utx, issues,
    anchorsMatch: JSON.stringify(anchors) === JSON.stringify(extractAnchors(rows)),
    season: { total: x.season.length, counts: count(x.season, x => x.source), invalidSeason,
      talentMentions: count(x.seasonTalents, t => t.status),
      talentDifferences: x.seasonTalents.filter(t => t.status !== 'match') },
    client: { rows: rows.length, ids: bound.skillIds.length, enchanted: rows.filter(r => r.enchanted).length,
      orphanedEnchants: bound.unlinkedEnchantments.length },
  }
}

export function checkAudit(report: Awaited<ReturnType<typeof auditSkills>>) {
  assert(report.anchorsMatch, 'Reference identity snapshot changed; inspect proposed anchors')
  assert.deepEqual(report.season.invalidSeason, [])
  assert.equal(report.season.talentMentions.unknown ?? 0, 0)
  for (const p of report.profileStats) {
    assert.deepEqual(p.conflicts, [], p.profile + ': acquisition/talent mismatch')
    assert.deepEqual(p.effectConflicts, [], p.profile + ': changed effect endpoint')
  }
  const { utx } = report
  assert.deepEqual(utx.decodeErrors, [])
  assert.deepEqual(utx.packageErrors, [])
  assert.equal(utx.decoded, utx.inventory)
  assert.equal(utx.fields.talent.unresolved, 0)
  assert.equal(utx.fields.icon_panel.unresolved, 0)
}
