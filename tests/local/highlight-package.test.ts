import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openUtx, type UtxPackage } from 'utx-engine'
import { openCooldown, defaults } from '../../src/cooldown/index.ts'
import { barsDefaults } from '../../src/bars/settings.ts'
import { openShared } from '../../src/theme/package.ts'
import { themeDefaults } from '../../src/theme/settings.ts'
import { openHighlights, previewAt, previewTrack } from '../../src/highlight/frames.ts'
import { highlightDefaults, presetsFor, tracks, type HighlightSettings } from '../../src/highlight/settings.ts'
import { persistentDefaults, persistentDesigns, renderPersistent } from '../../src/highlight/persistent.ts'
import { renderSkill, skillDefaults } from '../../src/highlight/skill.ts'
import { activationDefaults, activationDesigns, renderActivation } from '../../src/highlight/activation.ts'
import { openProof } from '../../tools/highlight/codec.ts'
import { skillBase } from '../../tools/studio/skill-base.ts'

const skill = 'fixtures/local/Scryde/SysTextures/L2_SkillTime.utx'
const patch = 'fixtures/local/Scryde-stock/SysTextures/patch.utx'
const neutral = { gauges: null, theme: null }
const active: HighlightSettings = {
  silver: { enabled: true, preset: 'glint', styles: {} },
  gold: { enabled: true, preset: 'off', styles: {} },
  shot: { enabled: true, preset: 'comet', styles: {} },
  flash: { enabled: true, preset: 'ring', styles: {} },
}

function intact(input: Uint8Array, output: Uint8Array, pkg: UtxPackage, pattern: RegExp, count: number) {
  assert.equal(input.length, output.length)
  const levels = pkg.textures.filter(m => pattern.test(m.path)).flatMap(t => t.levels).sort((a, b) => a.offset - b.offset)
  assert.equal(levels.length, count)
  let end = 0
  for (const { offset, length } of levels) {
    assert(offset >= end)
    assert.equal(Buffer.compare(input.subarray(end, offset), output.subarray(end, offset)), 0)
    end = offset + length
  }
  assert.equal(Buffer.compare(input.subarray(end), output.subarray(end)), 0)
}

test('All 548 preview frames agree with independently encoded and reopened UTX proof sheets', () => {
  const proof = openProof()
  let count = 0
  for (const track of tracks) {
    const stock = proof.stock(track)
    for (const preset of presetsFor(track)) {
      const source = stock.map((pixels, i) => {
        if (preset === 'standard') return pixels
        if (preset === 'off') return new Uint8Array(pixels.length)
        if (track === 'flash') {
          const design = activationDesigns.find(key => key === preset)
          assert(design)
          return renderActivation(activationDefaults(design), i)
        }
        const side = track === 'shot' ? 26 : 32
        const design = persistentDesigns.find(key => key === preset)
        assert(design)
        if (track === 'silver') return renderSkill(skillDefaults(design), i)
        return renderPersistent(persistentDefaults(design, side), side, i)
      })
      const bytes = Buffer.concat(proof.roundtrip(track, source))
      const style = { enabled: true, preset, styles: {} }
      const preview = previewTrack(track, style)
      assert(bytes.equals(preview), track + '/' + preset)
      const stride = bytes.length / stock.length
      for (const index of [0, 4, stock.length - 1]) {
        const single = previewAt(track, style, index)
        assert(bytes.subarray(index * stride, (index + 1) * stride).equals(single), track + '/' + preset + '/' + index)
      }
      count += stock.length
    }
  }
  assert.equal(count, 548)
  assert.throws(() => previewAt('shot', null, 13))
  assert.throws(() => previewAt('flash', null, -1))
  assert.throws(() => previewAt('silver', null, .5))
})

test('SkillTime: toggle tracks, cooldown and a foreign trigger have independent owners', async () => {
  const base = await readFile(skill)
  const pkg = openUtx('L2_SkillTime.utx', base)
  const offset = pkg.texture('TriggerOn.TriggerOn02').levels[0]!.offset
  const input = Buffer.from(base)
  input[offset] = input[offset]! ^ 1
  const src = openCooldown(input)
  for (const k of ['silver', 'gold'] as const) {
    assert(src.highlights.available(k) && src.highlights.standard(k))
    assert.deepEqual(src.highlights.pixels(k), previewTrack(k, null))
  }
  assert(!src.highlights.available('shot'))
  assert(input.equals(await src.build(null, highlightDefaults)))
  const result = await src.build(null, active)
  intact(input, result, pkg, /^ToggleEffect\.ToggleEffectG?\d+$/, 26)
  const after = openCooldown(result)
  assert(after.standard, 'toggle edits do not mark the cooldown as customized')
  for (const k of ['silver', 'gold'] as const) {
    assert(after.highlights.matches(k, active[k]))
    assert(!after.highlights.standard(k))
    assert.deepEqual(after.highlights.pixels(k), previewTrack(k, { ...active[k], enabled: false }))
  }
  const settings = { ...defaults, style: 'outline', numbers: 'elapsed', finish: 'glow' } as const
  const together = await src.build(settings, active)
  assert.equal(Buffer.compare(together, await after.build(settings)), 0)
  assert.equal(Buffer.compare(together, await openCooldown(await src.build(settings)).build(null, active)), 0)
  const silverOnly = await after.build(null, { ...highlightDefaults, silver: { ...active.silver, preset: 'standard' } })
  intact(result, silverOnly, pkg, /^ToggleEffect\.ToggleEffect\d+$/, 13)
  assert(openCooldown(silverOnly).highlights.standard('silver'))
  assert(openCooldown(silverOnly).highlights.matches('gold', active.gold))
  assert(input.equals(await after.build(null, { ...highlightDefaults, silver: { ...active.silver, preset: 'standard' },
    gold: { ...active.gold, preset: 'standard' } })))
  assert(base.equals(await readFile(skill)))
})

test('Patch: all 60 custom auto-shot and activation pairs survive one combined write', async () => {
  const input = await readFile(patch)
  const original = openShared('vitality', input)
  const variants = (track: 'shot' | 'flash') => presetsFor(track)
    .filter(preset => preset !== 'off' && preset !== 'standard')
    .map(preset => {
      const entry = { enabled: true, preset, styles: {} }
      return { entry, expected: previewTrack(track, entry) }
    })
  const loops = variants('shot'), bursts = variants('flash')
  assert.equal(loops.length * bursts.length, 60)
  for (const shot of loops) for (const flash of bursts) {
    const highlights = { ...highlightDefaults, shot: shot.entry, flash: flash.entry }
    const edited = original.build({ ...neutral, highlights })
    intact(input, edited, original.pkg, /^AutoShotItemWnd\.(ShotToggleEffect_|shotactivate_)\d+$/, 23)
    const reopened = openHighlights('vitality', edited, openUtx('patch.utx', edited))
    const pair = shot.entry.preset + '/' + flash.entry.preset
    assert.deepEqual(reopened.pixels('shot'), shot.expected, pair + ': DXT3')
    assert.deepEqual(reopened.pixels('flash'), flash.expected, pair + ': RGBA8')
  }
  assert(input.equals(await readFile(patch)))
})

test('Patch: both tracks, theme and vitality compose in one package with byte-exact selective resets', async () => {
  const input = await readFile(patch)
  const original = openShared('vitality', input)
  const src = original.highlights!
  for (const k of ['shot', 'flash'] as const) {
    assert(src.standard(k))
    assert.deepEqual(src.pixels(k), previewTrack(k, null))
  }
  const painted = original.build({ ...neutral, highlights: active })
  intact(input, painted, original.pkg, /^AutoShotItemWnd\.(ShotToggleEffect_|shotactivate_)\d+$/, 23)
  const modified = openShared('vitality', painted)
  for (const k of ['shot', 'flash'] as const) {
    assert(!modified.highlights!.standard(k))
    assert(modified.highlights!.matches(k, active[k]))
    assert.deepEqual(modified.highlights!.pixels(k), previewTrack(k, active[k]))
  }
  const bars = { ...barsDefaults, vitality: { ...barsDefaults.vitality, color: '#58CB23' } }
  const combo = { gauges: bars, theme: { ...themeDefaults, preset: 'moon' as const } }
  const together = original.build({ ...combo, highlights: active })
  assert.equal(Buffer.compare(together, modified.build(combo)), 0, 'order must not matter')
  const off = { ...highlightDefaults, shot: { ...active.shot, preset: 'off' as const } }
  const hidden = modified.build({ ...neutral, highlights: off })
  intact(painted, hidden, original.pkg, /^AutoShotItemWnd\.ShotToggleEffect_\d+$/, 13)
  const reopened = openShared('vitality', hidden)
  const pixels = reopened.highlights!.pixels('shot')
  assert(!pixels.some((v, i) => i % 4 === 3 && v))
  assert(reopened.highlights!.matches('flash', active.flash))
  assert.equal(Buffer.compare(painted, reopened.build({ ...neutral, highlights: active })), 0, 'replace from clean stock')
  const restore = { ...highlightDefaults, shot: { ...active.shot, preset: 'standard' as const },
    flash: { ...active.flash, preset: 'standard' as const } }
  assert(input.equals(modified.build({ ...neutral, highlights: restore })))
  assert(input.equals(await readFile(patch)))
})

test('Reapplying a legacy install keeps its live G frames but never bakes in cooldown or active skills', async () => {
  const backup = await readFile(skill)
  const original = openCooldown(backup)
  const visible = { ...active, gold: highlightDefaults.gold }
  const cooldown = { ...defaults, style: 'outline' as const }
  const installed = await original.build(cooldown, active)
  const keep = await original.build(null, { ...highlightDefaults, gold: active.gold })
  const base = skillBase(backup, installed)
  assert.equal(Buffer.compare(base, keep), 0)
  assert.equal(Buffer.compare(backup, await readFile(skill)), 0)
  const reader = openCooldown(base)
  assert.equal(Buffer.compare(await reader.build(null), keep), 0)
  assert.equal(Buffer.compare(await reader.build(cooldown, visible), installed), 0)
  const changed = await reader.build(cooldown, { ...visible, silver: { ...visible.silver, preset: 'corners' } })
  assert.notEqual(Buffer.compare(changed, installed), 0)
  intact(installed, changed, openUtx('L2_SkillTime.utx', backup), /^ToggleEffect\.ToggleEffect\d+$/, 13)
  assert.equal(skillBase(backup, await original.build(cooldown, visible)), backup)
})

test('A missing or incompatible track cannot own a slot or disable its sibling', async () => {
  const bytes = await readFile(skill)
  const pkg = openUtx('L2_SkillTime.utx', bytes)
  const item = pkg.texture('ToggleEffect.ToggleEffect001')
  const others = pkg.textures.filter(t => t.path !== item.path)
  for (const textures of [others, [...pkg.textures, { ...item, path: item.path.toUpperCase() }],
    [...others, { ...item, width: 16 }], [...others, { ...item, editable: false }]]) {
    const view = openHighlights('cooldown', bytes, { ...pkg, textures })
    assert(!view.available('silver'))
    assert(!view.standard('silver'))
    assert(view.standard('gold'))
    assert.throws(() => view.pixels('silver'))
    assert.throws(() => view.layer(active))
  }
})
