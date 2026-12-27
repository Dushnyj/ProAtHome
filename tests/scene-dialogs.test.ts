import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inflateSync } from 'node:zlib'
import { dialogGeometry } from '../tools/studio/scene-dialogs.ts'
import { materials } from '../src/theme/materials.ts'
import effects from '../assets/theme/option-skills.json' with { type: 'json' }

test('Scryde: client extents in the three top-level dialog records include no outer trim', () => {
  const cases = [
    ['npc', 878457, 330, 424], ['options', 1015347, 565, 408], ['character', 354595, 308, 533],
  ] as const
  for (const [id, offset, w, h] of cases) {
    const client = dialogGeometry[id]
    assert.equal(client.offset, offset)
    assert.deepEqual([client.width + 16, client.height + 17], [w, h])
  }
})

test('OtherTab: the two visible checkbox lists refer to real 16 × 16 content without duplicated tiles', () => {
  assert.equal(effects.rows.length, 2 * 15 + 2 * 10)
  assert.equal(new Set(effects.rows.map(row => row.tile)).size, effects.count)
  assert.equal(inflateSync(Buffer.from(effects.data, 'base64')).length, effects.count * 16 * 16 * 4)
  for (const { tile, name } of effects.rows) {
    assert(Number.isInteger(tile) && tile >= 0 && tile < effects.count)
    assert(name.trim().length > 0)
  }
  assert.equal(effects.rows[1]!.tile, effects.rows[31]!.tile, 'Frenzy is shared across lists')
})

test('Both nine-part tooltip families have every corner, edge and center, in native size', () => {
  for (const [file, start] of [['targets', 'ToolTip.tool0'], ['chat', 'ToolTip.tooltip']] as const) {
    for (let i = 1; i <= 9; i++) {
      const tile = materials.find(m => m.file === file && m.path === start + i)
      assert(tile, start + i)
      assert.deepEqual([tile.width, tile.height, tile.opacityKey], [8, 8, 'tips'])
    }
  }
})
