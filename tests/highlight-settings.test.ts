import assert from 'node:assert/strict'
import test from 'node:test'
import { activationDefaults } from '../src/highlight/activation.ts'
import { persistentDefaults } from '../src/highlight/persistent.ts'
import { skillDefaults } from '../src/highlight/skill.ts'
import {
  changeStyle, highlightDefaults, isStandardTrack, parseHighlights, presetsFor, styleFor, tracks, tracksFor,
  type HighlightSettings,
} from '../src/highlight/settings.ts'

test('Highlight defaults keep all four tracks untouched; off is a separate explicit choice', () => {
  assert.deepEqual(tracksFor('cooldown'), ['silver', 'gold'])
  assert.deepEqual(tracksFor('vitality'), ['shot', 'flash'])
  assert.deepEqual(parseHighlights(highlightDefaults), highlightDefaults)
  for (const track of tracks) {
    const entry = highlightDefaults[track]
    assert.equal(entry.enabled, false)
    assert(isStandardTrack(entry))
    assert.equal(styleFor(track, entry), null)
    assert.deepEqual(presetsFor(track).slice(0, 2), ['standard', 'off'])
    assert.equal(presetsFor(track).length, track === 'flash' ? 8 : 12)
    const empty = { ...entry, enabled: true, preset: 'off' as const }
    assert.equal(styleFor(track, empty), null)
    assert(!isStandardTrack(empty))
    assert.deepEqual(parseHighlights({ ...highlightDefaults, [track]: empty })[track], empty)
    for (const preset of presetsFor(track)) {
      if (preset === 'standard' || preset === 'off') continue
      const active = { ...entry, preset }
      const style = styleFor(track, active)!
      assert.equal(style.design, preset)
      assert.deepEqual(changeStyle(track, active, style), active)
      const edited = changeStyle(track, active, { ...style, opacity: 35, color: '#fc3f08' })
      assert.deepEqual(styleFor(track, edited), { ...style, opacity: 35, color: '#FC3F08' })
      assert.deepEqual(changeStyle(track, edited, style), active)
    }
  }
})

test('Highlight settings preserve inactive presets and distinguish slot size and flash styles', () => {
  const skill = skillDefaults('glint'), shot = persistentDefaults('glint', 26), flash = activationDefaults('glint')
  for (const [track, defaults] of [['silver', skill], ['shot', shot], ['flash', flash]] as const) {
    assert.deepEqual(styleFor(track, { ...highlightDefaults[track], preset: 'glint' }), defaults)
  }
  const input = {
    ...highlightDefaults,
    silver: { enabled: false, preset: 'off', styles: { glint: { ...skill, thickness: 3 } } },
  }
  const parsed = parseHighlights(input)
  input.silver.styles.glint.thickness = 2
  assert.equal(parsed.silver.styles.glint?.thickness, 3)
  assert(Object.isFrozen(parsed) && Object.isFrozen(parsed.silver) && Object.isFrozen(parsed.silver.styles))
  assert(Object.isFrozen(parsed.silver.styles.glint))
  assert.throws(() => parseHighlights({ ...parsed, shot: parsed.silver }))
  assert.throws(() => parseHighlights({ ...parsed, flash: parsed.silver }))
  assert.throws(() => changeStyle('flash', parsed.flash, skill))
  assert.throws(() => changeStyle('shot', parsed.shot, flash))
  const corners = persistentDefaults('corners')
  assert(corners.design === 'corners')
  assert.throws(() => changeStyle('shot', parsed.shot, { ...corners, inset: 3, length: 10 }))
})

test('Malformed, foreign and hidden style data is rejected without reading accessors', () => {
  const malformed = (styles: unknown) => ({ ...highlightDefaults, silver: { ...highlightDefaults.silver, styles } })
  const pulse = persistentDefaults('pulse')
  const unused = structuredClone(highlightDefaults) as Partial<HighlightSettings>
  delete unused.flash
  for (const input of [
    null, [], {}, unused, { ...highlightDefaults, extra: true },
    { ...highlightDefaults, shot: { ...highlightDefaults.shot, enabled: 1 } },
    { ...highlightDefaults, flash: { ...highlightDefaults.flash, preset: 'outline' } },
    { ...highlightDefaults, gold: { ...highlightDefaults.gold, preset: 'constructor' } },
    ...[[], null, { pulse: undefined }, { invalid: pulse }, { corners: pulse }, { off: {} }, { standard: {} },
      { pulse: { ...pulse, extra: false } }, { pulse: { ...pulse, minimum: 9 } }, { pulse: { ...pulse, opacity: NaN } },
      { pulse: { ...pulse, keyline: 'red' } }, { pulse: { ...pulse, accent: 123 } },
      JSON.parse('{"__proto__":{}}'), { [Symbol('bad')]: 1 }, new Date(),
    ].map(malformed),
  ]) assert.throws(() => parseHighlights(input))
  let accessed = false
  const style = { ...pulse, get opacity() { accessed = true; return 100 } }
  assert.throws(() => parseHighlights(malformed({ pulse: style })))
  assert.throws(() => parseHighlights(malformed({ get pulse() { accessed = true; return pulse } })))
  assert(!accessed)
})
