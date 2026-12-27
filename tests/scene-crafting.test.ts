import assert from 'node:assert/strict'
import test from 'node:test'
import { augmentation, crafting, craftLayout, enchant, macros } from '../tools/studio/scene-crafting.ts'
import { ScenePainter } from '../tools/studio/scene-draw.ts'
import { origin, viewport } from '../tools/studio/scene-layout.ts'
import type { Scene } from '../tools/studio/theme-scenes.ts'

// Capture only the native window shells; no DOM, screenshot, or game install
// is needed. The projected bounds include the protruding header and rails.
function shells(scene: Scene, paint: (p: ScenePainter) => void, actions = new Map<string, number>()) {
  const box = viewport(scene, false, 314, 233, 'fit')
  const result = new Map<string, { x: number; y: number; w: number; h: number }>()
  const painter = new ScenePainter({} as CanvasRenderingContext2D, () => undefined, {
    x: -1, y: -1, pressed: false, zoom: 1, rotation: 0, vertical: false, rows: 5,
    hidden: new Set(), offsets: new Map(), actions, front: '',
  })
  painter.layer = (id, x, y, w, h) => {
    const [ox, oy] = origin(id, false, box.width, box.height)
    x += ox
    y += oy
    assert(x >= 0 && y >= 0 && x + w <= box.width && y + h <= box.height, id + ' is clipped')
    for (const [other, r] of result) assert(x >= r.x + r.w || r.x >= x + w ||
      y >= r.y + r.h || r.y >= y + h, id + ' overlaps ' + other)
    result.set(id, { x, y, w, h })
  }
  paint(painter)
  return result
}

test('Scryde: eleven standard windows fit at native size, drawers do not inherit title margins', () => {
  const frames = new Map([...shells('enchant', enchant), ...shells('augmentation', augmentation),
    ...shells('crafting', crafting), ...shells('macros', macros)])
  assert.equal(frames.size, 11)
  for (const [name, [, width, height]] of Object.entries(craftLayout)) {
    const rect = frames.get(name)
    assert(rect, name)
    const outer = name.endsWith('DrawerWnd') ? [width, height - 27] : [width + 16, height + 17]
    assert.deepEqual([rect.w, rect.h], outer, name)
  }
})

test('Auxiliary panes open and close independently, without repositioning the main window', () => {
  const forge = shells('crafting', crafting, new Map([['RecipeManufactureWnd:tree', 1]]))
  assert(!forge.has('RecipeTreeWnd'))
  assert.deepEqual(forge.get('RecipeBookWnd'), shells('crafting', crafting).get('RecipeBookWnd'))
  const gear = shells('enchant', enchant, new Map([['ItemEnchantWnd:auto', 1]]))
  assert(!gear.has('ItemEnchantDrawerWnd'))
  assert.deepEqual(gear.get('MagicSkillDrawerWnd'), shells('enchant', enchant).get('MagicSkillDrawerWnd'))
})
