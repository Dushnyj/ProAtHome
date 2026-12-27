import assert from 'node:assert/strict'
import test from 'node:test'
import type { Deployment } from '../src/deploy/index.ts'
import { changeStyle, highlightDefaults, styleDefault, tracks, type HighlightSettings, type Track } from '../src/highlight/settings.ts'
import { current, fresh, snapshot, type Snapshot } from '../src/sets/index.ts'
import type { SharedEdit } from '../src/theme/package.ts'
import type { Engine } from '../tools/studio/engine.ts'
import { owns, packages, plan, Resource } from '../tools/studio/mods.ts'
import { highlightChanges } from '../tools/studio/highlight-labels.ts'

const initial = current(fresh())
const active = { enabled: true, preset: 'outline', styles: {} } as const
const both: Snapshot = {
  ...initial, highlightsEnabled: true,
  highlights: { ...highlightDefaults, silver: active, shot: active },
}
const skills = { ...both, highlights: { ...both.highlights, shot: highlightDefaults.shot } }
const shots = { ...both, highlights: { ...both.highlights, silver: highlightDefaults.silver } }
const stock = { ...initial, highlightsEnabled: true, highlights: {
  ...highlightDefaults, silver: { ...highlightDefaults.silver, enabled: true }, shot: { ...highlightDefaults.shot, enabled: true },
} }

function fixture(standard = true, retainedSkillFrames = false) {
  const base = new Uint8Array([0]), changed = new Uint8Array([1])
  const highlights = new Map(tracks.map(track => [track, { standard, base, current: changed }]))
  let outdated: Track | undefined
  let skillEdit: [unknown, HighlightSettings | null] | undefined, patchEdit: SharedEdit | undefined
  const engine = {
    standard, retainedSkillFrames, vitalityStandard: standard, highlights, skins: new Map(),
    async open() {}, async openShared() {},
    async highlightsMatch(file: string, settings: HighlightSettings) {
      return !outdated || !settings[outdated].enabled || (file === 'cooldown') !== ['silver', 'gold'].includes(outdated)
    },
    async build(settings: unknown, edits: HighlightSettings | null) {
      skillEdit = [settings, edits]
      return changed
    },
    async buildShared(file: string, settings: SharedEdit) {
      assert.equal(file, 'vitality')
      patchEdit = settings
      return changed
    },
  }
  const resources = (['cooldown', 'vitality'] as const).map(file => new Resource(file, engine as unknown as Engine))
  const view: Deployment = {
    state: standard ? 'original' : 'unknown', current: base, base, currentHash: 'A', baseHash: 'A',
    baseIsOriginal: standard, history: [], revision: '', applied: null, last: null,
    canUndo: false, canRestore: false, canRecover: false,
  }
  const apply = (set: Snapshot) => Promise.all(resources.map(r => r.load({
    ...view, state: 'applied', current: changed, currentHash: 'B', canRestore: true,
    canUndo: true, revision: '1', applied: snapshot(set),
  })))
  return {
    skills: resources[0]!, patch: resources[1]!, resources, view, apply, highlights,
    invalidate: (track: Track) => { outdated = track },
    edits: () => ({ skillEdit, patchEdit }),
  }
}

test('Only selected highlight series require their package, not the rest of the studio', async () => {
  assert.deepEqual(packages.filter(file => owns('highlights', file)), ['cooldown', 'vitality'])
  const f = fixture()
  await f.skills.load(f.view)
  assert(!plan(f.resources, skills).blocked)
  assert(plan(f.resources, shots).blocked)
  assert(!f.patch.required({ ...both, highlightsEnabled: false }))
  assert(!f.patch.required({ ...initial, highlightsEnabled: true }))
  await f.patch.load(f.view)
  assert.deepEqual(plan(f.resources, both).changes, f.resources)
  assert(!plan(f.resources, both).blocked)
  f.highlights.delete('gold')
  assert(!plan(f.resources, both).blocked)
  f.highlights.delete('shot')
  assert.deepEqual(f.patch.missingHighlights(both), ['shot'])
  assert(plan(f.resources, both).blocked)
  assert(!plan(f.resources, skills).blocked)
})

test('Independent switches restore only the removed series; stale native data forces just its own file', async () => {
  const f = fixture()
  await f.apply(both)
  assert.equal(plan(f.resources, both).changes.length, 0)
  assert.equal(f.skills.changeFor(shots), 'restore')
  assert.equal(f.patch.changeFor(skills), 'restore')
  assert.equal(f.skills.changeFor(skills), undefined)
  assert.equal(f.patch.changeFor(shots), undefined)
  const inactive = changeStyle('silver', active, { ...styleDefault('silver', 'pulse'), color: '#113355' })
  const other = { ...both, id: 'alternate', highlights: { ...both.highlights, silver: inactive } }
  assert.equal(plan(f.resources, other).changes.length, 0)
  const visible = changeStyle('shot', active, { ...styleDefault('shot', 'outline'), color: '#AA7733' })
  const edit = { ...both, highlights: { ...both.highlights, shot: visible } }
  assert.deepEqual(plan(f.resources, edit).changes, [f.patch])
  f.invalidate('silver')
  await f.apply(both)
  assert.deepEqual(plan(f.resources, both).changes, [f.skills])
})

test('Stock is a no-op on clean input but restores native frames over third-party overlays', async () => {
  const clean = fixture(true), prior = fixture(false)
  for (const f of [clean, prior]) {
    for (const r of f.resources) await r.load(f.view)
    assert.equal(plan(f.resources, initial).changes.length, 0)
    assert.equal(plan(f.resources, stock).changes.length, f === prior ? 2 : 0)
    await f.apply(both)
    for (const r of f.resources) {
      assert.equal(r.changeFor(stock), f === prior ? 'apply' : 'restore')
      assert.equal(r.changeFor(initial), 'restore')
    }
  }
})

test('A master with no tracks is inert; the independent series share their existing journals', async () => {
  const f = fixture()
  await f.apply(both)
  const dormant = { ...initial, highlightsEnabled: true }
  for (const r of f.resources) {
    assert(!r.required(dormant))
    assert.equal(r.changeFor(dormant), 'restore')
    assert.equal(r.contents(dormant), '')
  }
  assert.match(f.skills.contents(both), /Активные умения/)
  assert.match(f.patch.contents(both), /Автозаряды/)
  const stale = { ...f.view, state: 'applied' as const, applied: { broken: true }, canRestore: true }
  await f.skills.load(stale)
  assert(plan(f.resources, dormant).blocked, 'A broken shared snapshot must not silently erase the active layers')
})

test('A legacy ToggleEffectG selection is neither an edit nor a dependency in the studio', async () => {
  const f = fixture()
  const gold = { ...active, preset: 'off' as const }
  const only = { ...initial, highlightsEnabled: true, highlights: { ...highlightDefaults, gold } }
  const mixed = { ...both, highlights: { ...both.highlights, gold } }
  assert(!f.skills.required(only))
  assert.deepEqual(highlightChanges(highlightDefaults, only.highlights), [])
  assert(!plan(f.resources, only).blocked)
  for (const r of f.resources) await r.load(f.view)
  f.highlights.delete('gold')
  assert.deepEqual(plan(f.resources, only).changes, [])
  assert.deepEqual(f.skills.missingHighlights(mixed), [])
  assert.equal(f.skills.contents(only), '')
  assert.equal(f.skills.contents(mixed), f.skills.contents(both))
  await f.skills.build(mixed)
  const sent = f.edits().skillEdit![1]!
  assert.deepEqual(sent.gold, highlightDefaults.gold)
  assert.deepEqual(sent.silver, active)
  await f.apply(both)
  assert.deepEqual(plan(f.resources, mixed).changes, [])
})

test('Retiring the last skill overlay must not restore an entire legacy package', async () => {
  const f = fixture(true, true)
  await f.apply(skills)
  assert.equal(f.skills.changeFor(initial), 'apply')
  assert(!f.skills.usesBase(initial))
  await f.skills.build(initial)
  assert.deepEqual(f.edits().skillEdit, [null, null])
  await f.apply(initial)
  assert.equal(f.skills.changeFor(initial), undefined)
})

test('A single package build combines highlights with independent existing mods, without baking the others', async () => {
  const f = fixture(false)
  for (const r of f.resources) await r.build(both)
  const { skillEdit, patchEdit } = f.edits()
  assert.equal(skillEdit?.[0], null)
  assert.equal(skillEdit?.[1]?.silver.enabled, true)
  assert.equal(skillEdit?.[1]?.shot.enabled, false)
  assert.equal(patchEdit?.highlights?.shot.enabled, true)
  assert.equal(patchEdit?.highlights?.silver.enabled, false)
  assert.equal(patchEdit?.theme, null)
  assert.equal(patchEdit?.gauges, null)
  await f.apply(both)
  const combo: Snapshot = {
    ...both, enabled: true, settings: { ...both.settings, style: 'outline' },
    themeEnabled: true, theme: { ...both.theme, preset: 'moon' },
    barsEnabled: true, bars: { ...both.bars, vitality: { ...both.bars.vitality, color: '#113355' } },
  }
  for (const r of f.resources) {
    assert.equal(r.changeFor(combo), 'apply')
    await r.build(combo)
    assert(r.contents(combo).includes('Подсветка'))
  }
  const combined = f.edits()
  assert.deepEqual(combined.skillEdit?.[0], combo.settings)
  assert.equal(combined.patchEdit?.gauges?.vitality.color, '#113355')
  assert.equal(combined.patchEdit?.theme?.preset, 'moon')
  assert.equal(combined.patchEdit?.highlights?.shot.enabled, true)
  const noHighlights = { ...combo, highlightsEnabled: false }
  for (const r of f.resources) {
    assert.equal(r.changeFor(noHighlights), 'apply')
    await r.build(noHighlights)
  }
  assert(!f.edits().skillEdit?.[1])
  assert(!f.edits().patchEdit?.highlights)
})
