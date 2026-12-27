import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openUtx } from 'utx-engine'
import { defaults, demoPreview, digestTargets, openCooldown, type Settings } from '../../src/cooldown/index.ts'

const name = 'L2_SkillTime.utx'
const file = 'fixtures/local/Scryde/SysTextures/' + name
const custom: Settings = { ...defaults, style: 'outline', numbers: 'elapsed', finish: 'glow',
  shadeColor: '#050910', shadeOpacity: 47, fade: true }

test('local cooldown: all 369 DXT3 previews match reopened output, all other bytes survive', async () => {
  const original = await readFile(file)
  const source = new Uint8Array(original)
  const engine = openCooldown(source)
  source.fill(0) // The index owns a complete snapshot.
  const baseline = engine.frames(null)
  const preview = engine.frames(custom)
  assert.equal(preview.length, 4096 * 369)
  const output = await engine.build(custom)
  assert.equal(output.length, original.length)
  assert.deepEqual(openCooldown(output).frames(null), preview)
  assert.deepEqual(engine.frames(null), baseline)
  assert.deepEqual(await engine.build(custom), output)
  assert.notEqual(await digestTargets(original), await digestTargets(output))

  const pkg = openUtx(name, original)
  const targetBytes = new Uint8Array(original.length)
  let changed = 0
  for (const t of pkg.textures) {
    if (!/^(Rotation_Type\.cooltime\d+|CooltimeEnd\.CooltimeEnd\d+)$/.test(t.path)) continue
    const { offset, length } = t.levels[0]!
    targetBytes.fill(1, offset, offset + length)
    if (!original.subarray(offset, offset + length).equals(output.subarray(offset, offset + length))) changed++
  }
  assert.equal(changed, 369)
  for (let i = 0; i < original.length; i++) {
    if (!targetBytes[i]) assert.equal(output[i], original[i])
  }
  const unrelated = pkg.texture('TriggerOn.TriggerOn01').levels[0]!
  const otherEdit = original.slice().map((byte, i) => i === unrelated.offset ? byte ^ 1 : byte)
  assert.equal(await digestTargets(original), await digestTargets(otherEdit))
  assert.deepEqual(await readFile(file), original)
})

test('local cooldown: original sector geometry and all original end frames are preserved on request', async () => {
  const original = await readFile(file)
  const source = openCooldown(original)
  const radial: Settings = { ...defaults, style: 'radial', fade: false, numbers: 'none',
    finish: 'original', shadeColor: '#EF135E', shadeOpacity: 50 }
  const stock = await source.build(defaults)
  assert(original.equals(stock), 'The stock DXT3 alpha 11/15 must survive a no-op byte-for-byte.')
  const output = await source.build(radial)
  const after = openCooldown(output)
  for (let i = 0; i < 360; i++) {
    const mask = source.preview(null, i)
    const result = after.preview(null, i)
    assert.deepEqual(result, source.preview(radial, i))
    for (let p = 3; p < mask.length; p += 4) {
      // 50% rounds to alpha 128, encoded in DXT3 as 8/15.
      assert.equal(result[p], mask[p] ? 136 : 0)
    }
  }
  for (const t of openUtx(name, original).textures.filter(t => t.path.startsWith('CooltimeEnd.'))) {
    const { offset, length } = t.levels[0]!
    assert(original.subarray(offset, offset + length).equals(output.subarray(offset, offset + length)))
  }
  assert.deepEqual(await after.build(radial), output)
  assert.deepEqual(after.preview(radial, 120), source.preview(radial, 120))
  // A full replacement also erases authored content, including transparent pixels.
  const blank = await after.build({ ...defaults, style: 'none', numbers: 'none', finish: 'none' })
  const cleared = openCooldown(blank).frames(null)
  assert.equal(cleared.some((v, i) => i % 4 === 3 && v !== 0), false)
})

test('stock and custom builds ignore all 369 incoming overlays but preserve the rest of the user package', async () => {
  const original = await readFile(file)
  const clean = openCooldown(original)
  assert(clean.standard)
  for (let frame = 0; frame < 369; frame++)
    assert.deepEqual(demoPreview(null, frame), clean.preview(null, frame), 'reference frame ' + frame)
  const input = await clean.build(custom)
  const pkg = openUtx(name, input)
  const other = pkg.texture('TriggerOn.TriggerOn01').levels[0]!.offset
  input[other] = input[other]! ^ 1
  const before = input.slice()
  const priorMod = openCooldown(input)
  assert(!priorMod.standard)
  assert.deepEqual(priorMod.frames(null), clean.frames(custom))
  for (const settings of [defaults, { ...defaults, numbers: 'remaining', percent: true } as const,
    { ...custom, finish: 'original', outlineColor: '#FF0000' } as const,
    { ...defaults, finish: 'flash', intensity: 30 } as const]) {
    const expected = await clean.build(settings)
    expected[other] = input[other]!
    const result = await priorMod.build(settings)
    assert(Buffer.from(result).equals(expected), 'incoming mod leaked into ' + settings.style + '/' + settings.finish)
    assert(Buffer.from(openCooldown(result).frames(null)).equals(priorMod.frames(settings)))
  }
  assert.deepEqual(input, before)
})

test('local cooldown: seven horizon and shutter directions replace earlier mods without touching other data', async () => {
  const original = await readFile(file)
  const pkg = openUtx(name, original)
  const levels = pkg.textures.filter(t => /^(Rotation_Type\.cooltime|CooltimeEnd\.CooltimeEnd)\d+$/.test(t.path))
    .map(t => t.levels[0]!)
  assert.equal(levels.length, 369)
  const outside = (bytes: Uint8Array) => {
    const copy = Buffer.from(bytes)
    for (const { offset, length } of levels) copy.fill(0, offset, offset + length)
    return copy
  }
  const clean = openCooldown(original)
  let input = await clean.build(custom)
  const marker = pkg.texture('TriggerOn.TriggerOn01').levels[0]!.offset
  input[marker] = input[marker]! ^ 1 // Independent edit that must survive every replacement.
  const untouched = outside(input)
  const shared: Settings = { ...defaults, shadeColor: '#182844', shadeOpacity: 70, fade: true,
    lineColor: '#F6BE58', lineWidth: 2, lineGlow: true, numbers: 'remaining', percent: true, finish: 'flash' }
  const cases: Settings[] = []
  for (const horizonDirection of ['up', 'down', 'right', 'left'] as const)
    cases.push({ ...shared, style: 'horizon', horizonDirection })
  for (const shutterDirection of ['horizontal', 'vertical', 'diagonal'] as const)
    cases.push({ ...shared, style: 'shutter', shutterDirection })
  const seen = new Set<string>()
  for (const settings of cases) {
    const label = settings.style === 'horizon' ? settings.horizonDirection : settings.shutterDirection
    const output = await openCooldown(input).build(settings)
    assert(outside(output).equals(untouched), 'unrelated bytes changed: ' + label)
    const expected = await clean.build(settings)
    expected[marker] = input[marker]!
    assert(Buffer.from(output).equals(expected), 'previous overlay leaked into ' + label)
    const frames = openCooldown(output).frames(null)
    assert.equal(frames.length, 369 * 4096)
    assert(Buffer.from(frames).equals(clean.frames(settings)), 'reopened DXT3 differs from preview: ' + label)
    const digest = createHash('sha256').update(frames.subarray(0, 360 * 4096)).digest('hex')
    assert(!seen.has(digest), 'duplicate progress animation: ' + label)
    seen.add(digest)
    input = output
  }
  assert.equal(seen.size, 7)
})

test('default DXT3 light does not pulse or travel backwards across block boundaries', async () => {
  const engine = openCooldown(await readFile(file))
  for (const style of ['horizon', 'shutter', 'diagonal'] as const) {
    const settings: Settings = { ...defaults, style: style === 'horizon' ? 'horizon' : 'shutter',
      shutterDirection: style === 'diagonal' ? 'diagonal' : 'horizontal' }
    const frames = openCooldown(await engine.build(settings)).frames(null)
    let previous = 0
    // Exclude the entrance, color switch and exit. On black, premultiplied green
    // isolates the cyan stroke from the shadow, including its antialiased edges.
    for (let frame = 36; frame < 317; frame++) {
      let total = 0, weighted = 0, peak = 0
      for (let p = 0; p < 1024; p++) {
        const i = frame * 4096 + p * 4
        const light = frames[i + 1]! * frames[i + 3]! / 255
        const x = p % 32, y = p >> 5
        const pos = style === 'horizon' ? 31.5 - y : style === 'shutter'
          ? Math.abs(x - 15.5) : Math.abs(x + y - 31) * Math.SQRT1_2
        peak = Math.max(peak, light)
        total += light
        weighted += light * pos
      }
      assert(peak >= 235 * 0.9, 'dim stroke: ' + style + '/' + frame)
      const position = weighted / total
      assert(position >= previous - 0.0001, 'reversed: ' + style + '/' + frame)
      previous = position
    }
  }
})
