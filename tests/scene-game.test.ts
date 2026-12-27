import assert from 'node:assert/strict'
import test from 'node:test'
import { origin, viewport } from '../tools/studio/scene-layout.ts'
import { autoShotLayout, radarButtons, radarView, shortcutLayout, status } from '../tools/studio/game-geometry.ts'

test('Overview uses the full client without its title bar; only the presentation is scaled', () => {
  for (const [w, h] of [[307, 161], [935, 647], [1920, 1080]] as const) {
    for (const scale of ['fit', '1', '2']) {
      const box = viewport('overview', false, w, h, scale)
      assert.deepEqual([box.width, box.height], [1900, 1000])
      assert(Math.abs(box.cssWidth / box.cssHeight - 1.9) < 1e-10)
      if (scale === 'fit') assert(box.cssWidth <= w && box.cssHeight <= h)
    }
  }
})

test('Fit scales both axes together, even when the remaining CSS height is fractional', () => {
  for (const [w, h] of [[307, 161], [592, 370], [961, 523], [1919, 1080]] as const) {
    for (const scene of ['overview', 'windows', 'inventory', 'controls', 'shortcuts', 'radar', 'hud'] as const) {
      const v = viewport(scene, true, w, h, 'fit')
      assert(Math.abs(v.cssWidth / v.width - v.cssHeight / v.height) < 1e-10, scene + ' ' + w)
      assert(v.cssWidth <= w + 1e-10 && v.cssHeight <= h + 1e-10)
    }
  }
})

test('StatusWnd: native screenshot has 155px bars at x=27 and y=54, 67, 80 including the frame', () => {
  const { meterX, meterY, meterWidth, width, height } = status
  assert.deepEqual([width, height], [179, 80])
  assert.deepEqual(meterY.map(y => [meterX + 8, y + 31, meterWidth]), [[27, 54, 155], [27, 67, 155], [27, 80, 155]])
  assert.equal(status.expX + status.expWidth, meterX + meterWidth)
  assert.equal(status.vitalityY + 3, 77)
})

test('RadarMapWnd: five sockets agree with the 211 × 195 capture including button rims', () => {
  const sockets = radarButtons.map(b => [b.rimX, b.rimY + 9, b.x, b.y + 9])
  assert.deepEqual(sockets, [[33, 26, 36, 28], [50, 11, 53, 13], [169, 16, 173, 19], [178, 132, 181, 134], [163, 151, 166, 153]])
  assert.deepEqual([radarView.left, radarView.top + 9, radarView.side], [25, 9, 179])
  for (const b of radarButtons) {
    assert(b.rimX <= b.x && b.rimY <= b.y)
    assert(b.x + b.width <= b.rimX + b.size && b.y + b.height <= b.rimY + b.size)
    assert(b.rimX + b.size <= radarView.width && b.rimY + b.size <= radarView.height)
  }
})

test('ShortcutWndHorizontal: native 494 × 190 reference has 60 distinct slots, page 1 at the bottom', () => {
  const bar = shortcutLayout(false, 5)
  assert.deepEqual([bar.width, bar.height], [494, 190])
  assert.deepEqual(bar.slot(0, 0), [35, 154])
  assert.deepEqual(bar.slot(4, 11), [442, 2])
  assert.deepEqual(bar.group(0), [183, 152, 145, 38])
  assert.deepEqual(bar.group(4), [183, 0, 145, 38])
  const [x, y] = bar.slot(0, 10)
  assert.deepEqual([711 + x + 1, 841 + y + 1], [1117, 996])
})

test('Horizontal and vertical shortcuts share a 37 × 38 pitch and one central group per row', () => {
  for (let rows = 1; rows <= 5; rows++) {
    const horizontal = shortcutLayout(false, rows), vertical = shortcutLayout(true, rows)
    assert.deepEqual([vertical.width, vertical.height], [rows * 38, 494])
    const cells = new Set<string>()
    for (let row = 0; row < rows; row++) {
      const [x, y, w, h] = horizontal.group(row)
      assert.deepEqual(vertical.group(row), [y, x, h, w])
      for (let i = 0; i < 12; i++) {
        const [u, v] = horizontal.slot(row, i)
        assert.deepEqual(vertical.slot(row, i), [v, u])
        assert.equal(u, 35 + 37 * i)
        assert(u + 34 <= horizontal.width && v + 34 <= horizontal.height)
        assert.equal(u >= x && u < x + w, i >= 4 && i < 8)
        cells.add(u + ':' + v)
      }
    }
    assert.equal(cells.size, rows * 12)
  }
})

test('AutoShotItemWnd: weapon, pet and picker use their native offsets in both orientations', () => {
  const horizontal = autoShotLayout(false, true, 0)
  const vertical = autoShotLayout(true, true, 0)
  assert.deepEqual(horizontal.groups.map(g => g.header), [[16, -24], [104, -24]])
  assert.deepEqual(horizontal.groups.flatMap(g => g.slots), [[36, -30], [66, -30], [124, -30], [154, -30]])
  assert.deepEqual(vertical.groups.map(g => g.header), [[-23, 16], [-23, 106]])
  assert.deepEqual(vertical.groups.flatMap(g => g.slots), [[-29, 34], [-29, 63], [-29, 124], [-29, 153]])
  for (const v of [false, true]) {
    const example = autoShotLayout(v, false, 0)
    assert.equal(example.groups.length, 1)
    assert.equal(example.picker, undefined)
    for (let selected = 1; selected <= 4; selected++) {
      const { picker, groups } = autoShotLayout(v, true, selected)
      assert(picker)
      const [x, y] = groups.flatMap(g => g.slots)[selected - 1]!
      assert.equal(picker.x + (v ? 105 : 75), v ? x : x + 14)
      assert.equal(picker.y + (v ? 14 : 91), v ? y + 14 : y)
    }
  }
})

test('Fit keeps the picker and its parent on screen for all ten shortcut layouts', () => {
  for (const vertical of [false, true]) {
    const { width, height } = viewport('shortcuts', vertical, 285, 168, 'fit')
    const [ox, oy] = origin('shortcuts', false, width, height)
    for (let rows = 1; rows <= 5; rows++) {
      const bar = shortcutLayout(vertical, rows)
      const [x, y] = bar.anchor(width, height)
      assert(x + ox + bar.width <= width && y + oy + bar.height <= height)
      for (let selected = 1; selected <= 4; selected++) {
        const { picker } = autoShotLayout(vertical, true, selected)
        assert(picker)
        const left = x + ox + picker.x, top = y + oy + picker.y
        assert(left >= 0 && top >= 0 && left + picker.w <= width && top + picker.h <= height)
      }
    }
  }
})
