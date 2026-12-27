import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openUtx } from 'utx-engine'
import { barDefaults } from '../../src/bars/settings.ts'
import { filename, fileSize, demoVitality, openVitality, stockVitalityColor } from '../../src/bars/vitality.ts'

const path = 'fixtures/local/Scryde/SysTextures/' + filename
const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
const edges = ['Left', 'Center', 'Right']
const fills = edges.map(side => 'StatusWnd.Gauge_DF_LifeForce_' + side)
const icons = [1, 2, 3, 4, 5].map(level => 'StatusWnd.Icon_df_LifeForce_StatusWnd_0' + level)
const tracks = edges.map(side => 'StatusWnd.Gauge_DF_LifeForce_bg_' + side)
const paint = { color: '#CC66FF', brightness: 100, opacity: 70, flat: true }

test('patch.utx: preview matches the HUD crop, inactive vitality cells and unrelated bytes survive recoloring', async () => {
  const input = await readFile(path), hash = digest(input)
  const pkg = openUtx(filename, input)
  const engine = openVitality(input)
  assert.equal(input.length, fileSize)
  assert.equal(engine.standard, true)
  assert.equal(stockVitalityColor, '#709E21')
  const baseline = engine.preview(null)
  assert.equal(baseline.length, 5504)
  // The fixture uses a different window theme. Only stock fills and levels
  // should match; the three empty tracks are supplied by the connected file.
  assert.deepEqual(baseline.subarray(0, 5312), demoVitality(null).subarray(0, 5312))
  assert.deepEqual(baseline, engine.preview(barDefaults))
  const output = await engine.build(paint)
  const after = openUtx(filename, output)
  assert.equal(output.length, input.length)
  assert.equal(openVitality(output).standard, false)
  const result = engine.preview(paint)
  assert.deepEqual(result, demoVitality(paint, baseline))
  const bytes = Buffer.from(output.buffer, output.byteOffset, output.byteLength)
  const ranges = [...fills, ...icons].map(n => pkg.texture(n).levels[0]!).sort((a, b) => a.offset - b.offset)
  let end = 0
  for (const { offset, length } of ranges) {
    assert(input.subarray(end, offset).equals(bytes.subarray(end, offset)))
    end = offset + length
  }
  assert(input.subarray(end).equals(bytes.subarray(end)))

  const activeByLevel: number[] = []
  let index = 0
  for (const n of [...fills, ...icons, ...tracks]) {
    const source = pkg.pixels(n).rgba, changed = after.pixels(n).rgba
    assert.deepEqual(baseline.subarray(index, index + source.length), source)
    assert.deepEqual(result.subarray(index, index + source.length), changed)
    index += source.length
    let count = 0
    for (let i = 0; i < source.length; i += 4) {
      const expected = source.subarray(i, i + 4)
      // Independent oracle: green pigment is brighter than every unlit cell.
      const active = expected[3]! > 0 && !tracks.includes(n) && expected[1]! > 80
      const value = changed.subarray(i, i + 4)
      if (active) {
        count++
        assert.deepEqual(Array.from(value), [204, 102, 255, Math.round(expected[3]! * .7)])
      } else assert.deepEqual(value, expected)
    }
    if (icons.includes(n)) activeByLevel.push(count)
  }
  assert.deepEqual(activeByLevel, [0, 24, 40, 56, 80])
  assert.equal(index, baseline.length)
  assert.equal(digest(input), hash)
})

test('patch.utx: stock and successive edits replace earlier tints without replacing custom track textures', async () => {
  const input = await readFile(path)
  const original = openUtx(filename, input)
  const image = original.pixels(tracks[1]!)
  image.rgba.set([83, 42, 190, 245])
  const themed = original.build([{ path: tracks[1]!, image }]).bytes
  const base = openVitality(themed)
  assert.equal(base.standard, true)
  assert.notDeepEqual(base.preview(null), demoVitality(null))
  assert.deepEqual(base.preview(barDefaults), base.preview(null))
  const applied = openVitality(await base.build(paint))
  assert.deepEqual(applied.preview(null), base.preview(paint))
  const next = { ...barDefaults, color: '#00D5BD', brightness: 120, opacity: 38 }
  assert.equal(digest(await applied.build(next)), digest(await base.build(next)))
  assert.equal(digest(await applied.build(barDefaults)), digest(themed))
  const mutable = base.preview(null)
  mutable.fill(0)
  assert.notDeepEqual(mutable, base.preview(null))
  assert.throws(() => openVitality(input.subarray(1)))
  assert.throws(() => demoVitality(paint, new Uint8Array(10)))
  await assert.rejects(() => applied.build({ ...next, brightness: 151 }))
  for (const color of ['#FFFFFF', '#000000']) {
    const material = base.preview({ ...barDefaults, color })
    assert.notEqual(material[64], material[80])
  }
})
