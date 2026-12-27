import assert from 'node:assert/strict'
import test from 'node:test'
import { inflateSync } from 'node:zlib'
import sprites from '../assets/theme/window-samples.json' with { type: 'json' }
import wardrobe from '../assets/theme/wardrobe/samples.json' with { type: 'json' }
import { desktop } from '../tools/studio/scene-layout.ts'
import {
  actions, bag, chat, gear, gridPanels, origin, outer, skillColumns, skillGroups, skillHeight,
  skillStart, skillView, slotStep, systemChat,
} from '../tools/studio/window-geometry.ts'
import { origin as sceneOrigin } from '../tools/studio/scene-layout.ts'

test('Only content sprites remain static; controls and backing plates use the UTX provider', () => {
  assert.deepEqual(Object.keys(sprites).sort(), ['actions', 'bag', 'currency', 'gear', 'henna', 'role', 'skills'])
})

test('SystemMsgWnd shares the left anchor and clears the main chat at every desktop size', () => {
  assert.equal(systemChat.width, 348)
  assert.equal(systemChat.height, 128)
  assert.equal(systemChat.height - 2 * chat.inset, 92)
  for (const [w, h] of [[1900, 1000], [1920, 1080]] as const) {
    const [x, y] = sceneOrigin('system-chat', true, w, h)
    const [cx, cy] = sceneOrigin('chat', true, w, h)
    const bottom = y + desktop.height - chat.height + 2 - systemChat.gap
    assert.equal(x, cx)
    assert.equal(cy + desktop.height - chat.height + 2 - bottom, 4)
    assert.equal(bottom, h - 189)
    assert(bottom - systemChat.height > 203, 'party and system messages overlap')
  }
})

test('Scryde: client dimensions and outer bounds include the native rails and title', () => {
  assert.deepEqual(outer('inventory'), { width: 570, height: 411 })
  assert.deepEqual(outer('actions'), { width: 316, height: 541 })
  assert.deepEqual(outer('skills'), { width: 276, height: 527 })
  assert.deepEqual(outer('menu'), { width: 180, height: 393 })
  assert.deepEqual(outer('clan'), { width: 345, height: 421 })
  assert.deepEqual(outer('quest'), { width: 288, height: 461 })
  assert.deepEqual([chat.width, chat.height], [348, 187])
  assert.deepEqual([chat.inset, chat.foot], [18, 46])
})

test('InventoryWnd: 9 × 8 grid uses 252 + 72 native texels, not a rescaled power-of-two sheet', () => {
  const x = 1164 + origin.x, y = 426 + origin.y
  assert.deepEqual([x + bag.x + 1, y + bag.y], [1382, 494])
  assert.equal(y + bag.y + bag.rows * slotStep, 782)
  assert.deepEqual(gridPanels(bag.columns), [{ offset: 0, width: 252 }, { offset: 252, width: 72 }])
  assert.deepEqual(gear.slice(0, 3).map(([u, v]) => [x + u, y + v]), [[1180, 472], [1180, 511], [1180, 550]])
  assert.equal(gear.length * 32, wardrobe.gear.width)
})

test('ActionWnd and MagicSkillWnd: every populated row agrees with the game reference', () => {
  assert.deepEqual(actions.map(g => 34 + origin.y + g.top), [96, 263, 358, 453])
  assert.equal(615 + origin.x + 7, 630)
  assert.deepEqual(gridPanels(8), [{ offset: 0, width: 252 }, { offset: 252, width: 36 }])
  assert.deepEqual(gridPanels(skillColumns), [{ offset: 0, width: 216 }])
  let top = 43 + origin.y + skillStart
  const headers = skillGroups.map(g => {
    const y = top
    top += skillHeight(g.count)
    return y
  })
  assert.deepEqual(headers, [117, 189, 369, 513, 657, 729])
  assert.equal(43 + origin.y + skillView.y + skillView.height, 521)
  assert.equal(skillHeight(0), 20)
  for (const [groups, sheet] of [[actions, sprites.actions], [skillGroups, wardrobe.skills]] as const) {
    let count = 0
    for (const group of groups) {
      assert.equal(group.start, count)
      count += group.count
    }
    assert.equal(sheet.width, 32 * count)
    assert.equal(sheet.height, 32)
  }
  for (const [name, s] of [...Object.entries(sprites), ...Object.entries(wardrobe)]) {
    assert.equal(inflateSync(Buffer.from(s.pixels, 'base64')).length, s.width * s.height * 4, name)
  }
})
