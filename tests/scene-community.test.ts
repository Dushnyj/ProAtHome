import assert from 'node:assert/strict'
import { test } from 'node:test'
import { achievements, community, communityLayout, services } from '../tools/studio/scene-community.ts'
import { ScenePainter } from '../tools/studio/scene-draw.ts'
import { materials } from '../src/theme/materials.ts'

function shell(draw: (p: ScenePainter) => void, actions = new Map<string, number>()) {
  const p = new ScenePainter({} as CanvasRenderingContext2D, () => undefined, {
    x: -1, y: -1, pressed: false, zoom: 1, rotation: 0, vertical: false, rows: 5,
    hidden: new Set(), offsets: new Map(), actions, front: '',
  })
  const rects = new Map<string, number[]>()
  p.layer = (id, x, y, w, h) => { rects.set(id, [x, y, w, h]) }
  draw(p)
  return rects
}

test('BBS frame matches BoardWnd client area and keeps the HTML viewport inside the trim', () => {
  const [offset, width, height] = communityLayout.BoardWnd
  assert.deepEqual([offset, width, height], [157804, 784, 578])
  for (const [id, draw] of [['community', community], ['achievements', achievements]] as const) {
    const rect = shell(draw).get(id)
    assert(rect)
    assert.deepEqual(rect.slice(2), [width + 16, height + 17])
    assert.equal(rect[0]! + rect[2]! / 2, 450)
    assert(Math.abs(rect[1]! + rect[3]! / 2 - 275) <= .5)
  }
})

test('Closing the seven-button Scryde drawer leaves its main service key anchored', () => {
  const [, w, h] = communityLayout.ScrydeServicesWnd
  const [, width, height] = communityLayout.ScrydeServicesDrawerWnd
  assert.deepEqual([width, height], [w - 16, 7 * 22 + 4])
  const open = shell(services).get('services')!
  const closed = shell(services, new Map([['services:collapse', 1]])).get('services')!
  assert.deepEqual(open.slice(2), [w, h + height])
  assert.deepEqual(closed, [open[0], open[1]! + height, w, h])
})

test('BBS, service and achievement controls use native states from their own packages', () => {
  const registry = new Map(materials.map(m => [m.file + ':' + m.path, m]))
  for (const key of ['A', 'B', 'C']) for (const state of ['', '_over', '_down', '_selected', '_disable']) {
    const asset = registry.get('tabs:SubTab.SubTabButton_' + key + state)
    assert(asset)
    assert.deepEqual([asset.group, asset.width, asset.height], ['services', 32, 32])
  }
  for (const suffix of ['', '_Over', '_Down']) {
    assert.equal(registry.get('community:Button.Button29_DF' + suffix)?.group, 'community')
    assert.equal(registry.get('community:Achiv.Done_DF' + suffix)?.group, 'achievements')
    const face = registry.get('vitality:ScrydeServicesWnd.HtmlWnd_BTN01' + suffix.toLowerCase())
    assert.equal(face?.group, 'services')
    assert.deepEqual(face?.split, [63, 210, 273, 22, 22, 22])
  }
})
