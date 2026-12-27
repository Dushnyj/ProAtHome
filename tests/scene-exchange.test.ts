import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exchange, exchangeColumns, exchangeLayout } from '../tools/studio/scene-exchange.ts'
import { ScenePainter } from '../tools/studio/scene-draw.ts'
import { materials } from '../src/theme/materials.ts'

test('World Trade: native column runs cover both 958px lists and the 558px register list', () => {
  for (const [name, columns] of Object.entries(exchangeColumns)) {
    const [, width, height] = exchangeLayout[name as keyof typeof exchangeColumns]
    assert.equal(columns.reduce((sum, w) => sum + w, 0), width, name)
    const rows = name === 'GroupsList' || name === 'LotsList' ? 9 : 10
    assert.equal(Math.floor((height - 19) / 45), rows, name)
  }
  assert.deepEqual(exchangeLayout.WorldExchangeBuyWnd.slice(1), [990, 721])
  assert.deepEqual(exchangeLayout.WorldExchangeRegiWnd.slice(1), [990, 721])
  assert.deepEqual(exchangeLayout.ItemBuyPopUp_Wnd.slice(1), [426, 287])
  assert.deepEqual(exchangeLayout.Dialog_Wnd.slice(1), [426, 287])
})

test('World Trade: the inventory follows the registration window, not the browse or history tab', () => {
  for (const view of [0, 1, 2]) {
    const painter = new ScenePainter({} as CanvasRenderingContext2D, () => undefined, {
      x: -1, y: -1, pressed: false, zoom: 1, rotation: 0, vertical: false, rows: 5,
      hidden: new Set(), offsets: new Map(), actions: new Map([['exchange:view' + view, 1]]), front: '',
    })
    let layers = 0
    painter.layer = (id, x, y, w, h, _draw, children = []) => {
      layers++
      assert.equal(id, 'exchange')
      assert.deepEqual([w, h], [990, 721])
      assert.equal(y, -86)
      assert.equal(x, view === 1 ? 68 : -45)
      assert.deepEqual(children, view === 1 ? [{ x: -226, y: 190, w: 224, h: 331 }] : [])
      // A 1246×757 native viewport includes the 7px header overhang.
      assert(y - 7 + 103 >= 0 && y + h + 103 <= 757)
      assert(x - (view === 1 ? 226 : 0) + 173 >= 0 && x + w + 173 <= 1246)
    }
    exchange(painter)
    assert.equal(layers, 1)
  }
})

test('World Trade: both switch buttons expose the complete 29-frame hovered state', () => {
  const market = new Map(materials.filter(m => m.file === 'vitality').map(m => [m.path, m]))
  for (const id of ['BlueGreen', 'Enchant']) {
    const states = ['Normal', 'Disable', ...Array.from({ length: 29 }, (_, i) =>
      'Over_' + String(i + 1).padStart(4, '0'))]
    for (const name of states) {
      const key = 'WorldExchangeWnd.WE_BTN' + id + '_' + name
      const part = market.get(key)
      assert(part, key)
      assert.equal(part.group, 'exchange')
      assert.deepEqual([part.width, part.height], [256, 64])
    }
  }
})
