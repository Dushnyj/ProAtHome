import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inflateSync } from 'node:zlib'
import { themeArchives } from '../tools/theme-packs.ts'
import { materials } from '../src/theme/material-index.ts'
import { groupReferences, previewPacks, referenceSpan } from '../src/theme/reference-layout.ts'
import { native, unpack } from '../src/theme/references.ts'
import stock from '../src/theme/stock.json' with { type: 'json' }

test('window packs partition the original archive including all native mip levels', () => {
  const full = inflateSync(Buffer.from(stock.data, 'base64'))
  const packs = themeArchives()
  const offsets = new Set<number>()
  let length = 0
  for (const [key, records] of groupReferences(materials)) {
    const slices = unpack(packs.get(key)!, records)
    for (const m of records) {
      assert(!offsets.has(m.offset), m.path)
      offsets.add(m.offset)
      const part = slices.get(m.offset)!
      assert.equal(part.length, referenceSpan(m))
      assert(full.subarray(m.offset, m.offset + part.length).equals(part), m.path)
      length += part.length
      for (const [level, image] of [m, ...(m.mips ?? [])].entries()) {
        const start = image.offset - m.offset
        const packed = part.subarray(start, start + image.length)
        assert.deepEqual(packed, native(m, level), m.path + ':' + level)
      }
    }
  }
  assert.equal(length, full.length)
  assert.equal(offsets.size, materials.length)
  for (const keys of Object.values(previewPacks)) {
    for (const key of keys) assert(packs.has(key), key)
  }
  const hud = groupReferences(materials).get('hud')!
  assert.throws(() => unpack(packs.get('hud')!, hud.slice(1)))
})
