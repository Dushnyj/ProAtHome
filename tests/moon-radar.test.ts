import assert from 'node:assert/strict'
import test from 'node:test'
import { inflateSync } from 'node:zlib'
import cat from '../assets/theme/radar-cat.json' with { type: 'json' }
import { materials, paint, stockPixels } from '../src/theme/materials.ts'
import { themeDefaults, type ThemeStyle } from '../src/theme/settings.ts'

const moon = { ...themeDefaults, preset: 'moon' } as const
const base = moon.styles.moon
function style(patch: Partial<ThemeStyle>) {
  return { ...moon, styles: { ...moon.styles, moon: { ...base, ...patch } } }
}

function atlas(name: string) {
  const tile = materials.find(m => m.path === 'RadarMap.RadarMap_DF_' + name)
  assert(tile, name)
  return tile
}

const stamp = inflateSync(Buffer.from(cat.data, 'base64'))
function catAlpha(x: number, y: number) {
  const u = x - cat.left, v = y - cat.top
  if (u < 0 || u >= cat.width || v < 0 || v >= cat.height) return 0
  return stamp[(v * cat.width + u) * 4 + 3]!
}

test('Moon: the original kitten sits on the fixed bezel outside the map and compass', () => {
  const m = atlas('Highlight')
  const painted = paint(m, moon)
  const recolored = paint(m, style({ colors: { ...base.colors, trim: '#EB4646', accent: '#16FFFF' } }))
  assert.equal(stamp.length, cat.width * cat.height * 4)
  let opaque = 0, amber = 0
  for (let y = 0; y < cat.height; y++) for (let x = 0; x < cat.width; x++) {
    const j = (cat.width * y + x) * 4
    if (!stamp[j + 3]) continue
    const u = cat.left + x, v = cat.top + y
    assert(u >= 0 && u < 67 && v >= 130 && v < 180)
    assert(Math.hypot(u - 89.5, v - 89.5) >= 78)
    if (stamp[j + 3] !== 255) continue
    const i = (v * m.width + u) * 4
    for (let c = 0; c < 4; c++) {
      assert.equal(painted[i + c], stamp[j + c])
      assert.equal(recolored[i + c], stamp[j + c])
    }
    opaque++
    if (u >= 18 && v >= 153 && v <= 162 && stamp[j]! > 190 && stamp[j + 1]! > 85 && stamp[j + 2]! < 120) amber++
  }
  assert(opaque >= 600 && amber >= 16, 'Missing fur or amber details')
  assert.equal(paint(m, { ...moon, groups: { ...moon.groups, radar: false } }), stockPixels(m))
})

test('Moon: the glass slider leaves metal, compass, button cutouts and atlas padding intact', () => {
  const clear = style({ opacity: { ...base.opacity, radar: 0 } })
  for (const tile of materials.filter(m => m.group === 'radar' && /_Highlight$|_Ring$|Btn(_Over|_Down)?$/.test(m.path))) {
    const source = stockPixels(tile), opaque = paint(tile, moon), faded = paint(tile, clear)
    let failures = 0
    for (let i = 0; i < opaque.length; i += 4) {
      const col = i / 4 % tile.width, row = Math.floor(i / 4 / tile.width)
      const glass = tile.path.endsWith('_Highlight') && Math.hypot(col - 89.5, row - 89.5) < 69
      const alpha = source[i + 3]
      const a = tile.path.endsWith('_Highlight') ? catAlpha(col, row) : 0
      const combined = Math.round(a + alpha! * (1 - a / 255))
      if (opaque[i + 3] !== combined || faded[i + 3] !== (glass ? 0 : combined)) failures++
      for (let c = 0; c < 3; c++) {
        if ((!alpha && !a || glass) && opaque[i + c] !== source[i + c]) failures++
        if (opaque[i + c] !== faded[i + c]) failures++
      }
    }
    assert.equal(failures, 0, tile.path)
  }
})

test('Moon: amethyst tint is independent of silver and zoom states are distinct', () => {
  const bezel = atlas('Highlight')
  const before = paint(bezel, moon)
  const after = paint(bezel, style({ colors: { ...base.colors, accent: '#D14942' } }))
  const stone = 4 * (90 * bezel.width + 165), rail = 4 * (90 * bezel.width + 169)
  assert(before[stone + 2]! > before[stone]! && after[stone + 2]! < after[stone]!)
  assert.deepEqual(after.slice(rail, rail + 4), before.slice(rail, rail + 4))
  for (const name of ['PlusBtn', 'MinusBtn', 'OptionBtn']) {
    const states = ['', '_Over', '_Down'].map(state => paint(atlas(name + state), moon))
    assert.notDeepEqual(states[0], states[1])
    assert.notDeepEqual(states[1], states[2])
    assert.notDeepEqual(states[0], states[2])
  }
})
