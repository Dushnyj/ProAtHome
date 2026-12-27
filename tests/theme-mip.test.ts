import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { materials, native } from '../src/theme/materials.ts'

// SHA-256 of the entire payload (sans 128-byte DDS header) from the stock export.
// The three sub-block mips are each one 16-byte DXT block, even at 1×1.
test('the three GroupBox backgrounds keep all four native DXT levels in DDS order', () => {
  const fingerprints = {
    GroupBox_DF: '198cd064164685221a3a49a7b6461fb19acf7676ccf193418818cb049a73ef31',
    GroupBox_DF_Text: 'c93789b8a800d6c6c6954dd920b3343fe753ce372a612efa7518dc1ad8eec7fb',
    GroupBox_DF_2nd: '626db478b5052e03e55494b1df5eaa2944a845c9bfef9898f5a0a6f70210c520',
  }
  for (const [name, expected] of Object.entries(fingerprints)) {
    const m = materials.find(t => t.file === 'bars' && t.path === 'GroupBox.' + name)
    assert(m)
    assert.equal(m.group, 'windows')
    assert.equal(m.mips?.length, 3)
    const levels = [0, 1, 2, 3].map(i => native(m, i))
    assert.deepEqual(levels.map(b => b.length), [64, 16, 16, 16])
    assert.equal(createHash('sha256').update(Buffer.concat(levels)).digest('hex'), expected)
    assert.throws(() => native(m, 4), RangeError)
  }
})
