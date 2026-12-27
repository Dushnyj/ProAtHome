import assert from 'node:assert/strict'
import test from 'node:test'
import type { Deployment } from '../src/deploy/index.ts'
import { markerDefaults, type MarkerSettings } from '../src/marker/settings.ts'
import { current, fresh, snapshot } from '../src/sets/index.ts'
import type { Engine } from '../tools/studio/engine.ts'
import { editorFor, owns, packages, plan, Resource, shared } from '../tools/studio/mods.ts'

const initial = current(fresh())
const stock = { ...initial, markerEnabled: true }
const orbit = { ...stock, marker: { ...markerDefaults, preset: 'orbit' as const } }
const base = new Uint8Array([10]), modified = new Uint8Array([20])

function fixture(standard: boolean) {
  const opens: [Uint8Array | undefined, Uint8Array | undefined, boolean][] = []
  let sameMips = true
  const engine = {
    markerStandard: standard,
    async openMarker(bytes?: Uint8Array, current?: Uint8Array, reuse = false) { opens.push([bytes, current, reuse]) },
    async markerMatches(settings: MarkerSettings) {
      assert.deepEqual(settings, orbit.marker)
      return sameMips
    },
    async buildMarker(bytes: Uint8Array, settings: MarkerSettings) {
      assert.equal(bytes, base, 'Build on the verified backup, not the previously installed marker')
      assert.deepEqual(settings, orbit.marker)
      return modified
    },
  }
  const resource = new Resource('marker', engine as unknown as Engine)
  const view: Deployment = {
    state: standard ? 'original' : 'unknown', current: base, base, currentHash: 'A', baseHash: 'A',
    baseIsOriginal: standard, history: [], revision: '', applied: null, last: null,
    canUndo: false, canRestore: false, canRecover: false,
  }
  const applied: Deployment = { ...view, state: 'applied', current: modified, currentHash: 'B', canRestore: true,
    canUndo: true, revision: '1', applied: snapshot(orbit) }
  return { resource, opens, view, applied, invalidate: () => { sameMips = false } }
}

test('Movement marker owns just one UTX and is not a window theme dependency', () => {
  assert.deepEqual(packages.filter(id => owns('marker', id)), ['marker'])
  assert.equal(editorFor('marker'), 'marker')
  assert(!shared('marker') && !owns('theme', 'marker'))
  const { resource } = fixture(true)
  assert(!resource.required({ ...initial, themeEnabled: true, barsEnabled: true }))
  assert(!plan([resource], initial).blocked)
  assert(plan([resource], orbit).blocked, 'A set asking for the marker requires its own file')
  resource.copy = base
  assert(!plan([resource], orbit).blocked)
  assert(resource.usesBase(stock))
})

test('Movement marker keeps the installed and base views separate and checks the full native chain', async () => {
  const { resource, opens, view, applied, invalidate } = fixture(false)
  await resource.load(view)
  assert.equal(resource.changeFor(stock), 'apply', 'Stock must replace a third-party marker')
  assert.equal(resource.changeFor(initial), undefined)
  await resource.load(applied)
  assert.deepEqual(opens, [[base, undefined, false], [undefined, modified, true]])
  assert.equal(await resource.build(orbit), modified)
  assert.equal(resource.changeFor({ ...orbit, themeEnabled: true, targetsEnabled: true }), undefined)
  assert.equal(resource.changeFor(initial), 'restore', 'Off must restore the previous third-party marker')
  assert.equal(resource.changeFor(stock), 'apply')
  invalidate()
  await resource.load({ ...applied, revision: '2' })
  assert.equal(opens.length, 2, 'The same observed bytes need not cross the worker boundary again')
  assert.equal(resource.changeFor(orbit), 'apply', 'An outdated mip chain must not count as already applied')
})

test('Marker rollback and verification failures cannot silently disappear from global Apply', async () => {
  const { resource, applied } = fixture(true)
  await resource.load(applied)
  assert.equal(resource.changeFor(stock), 'restore')
  assert.equal(resource.changeFor(initial), 'restore')
  await resource.load({ ...applied, applied: { broken: true } })
  assert(plan([resource], initial).blocked)
  resource.clear()
  resource.unverified = true
  assert(plan([resource], initial).blocked)
})
