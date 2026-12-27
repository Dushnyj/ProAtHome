import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { themePresets } from '../../src/theme/settings.ts'
import { additional } from '../../tools/studio/theme-scenes.ts'

// An offline and disposable context. No directory picker, game, or application
// scripts injected into the page; the UI and its visible canvas are the API.
const browser = await chromium.launch({
  channel: process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium'), headless: true,
})
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1540, height: 900 } })
  page.setDefaultTimeout(8000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  const q = (s: string) => page.locator(s)
  await page.goto(pathToFileURL(resolve('dist/ProAtHome.html')).href + '#theme')
  const ready = () => q('.theme-stage[data-ready=true]').waitFor()
  await ready()
  await q('#enabled').check()
  const picker = q('[data-stage=window]')
  const canvas = q('canvas[data-stage=image]')
  const ids = await picker.locator('option').evaluateAll(nodes => nodes.map(n => (n as HTMLOptionElement).value).filter(Boolean))
  assert.deepEqual(ids.slice().sort(), Object.keys(additional).sort())
  const select = async (scene: string) => {
    await picker.selectOption(scene)
    await ready()
    assert.equal(await picker.inputValue(), scene)
  }
  async function pixels() {
    await page.mouse.move(0, 0)
    await ready()
    return canvas.evaluate((el: HTMLCanvasElement) => {
      const buf = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data
      let code = 0
      for (let i = 0; i < buf.length; i++) code = (Math.imul(code, 31) + buf[i]!) | 0
      return code
    })
  }
  const sets = new Map(ids.map(id => [id, new Set<number>()]))
  for (const preset of themePresets) {
    await q('.theme-card:has([data-preset=' + preset + '])').click()
    await q('#saved[data-saved=true]').waitFor({ state: 'attached' })
    for (const id of ids) {
      await select(id)
      sets.get(id)!.add(await pixels())
    }
  }
  for (const [id, values] of sets) assert.equal(values.size, themePresets.length, id + ' is not following all seven presets')
  console.log('Additional windows:', ids.length, 'scenes ×', themePresets.length, 'distinct presets')
  await q('.theme-card:has([data-preset=moon])').click()
  const point = async (x: number, y: number, desktop = false) => {
    const rect = await canvas.boundingBox()
    assert(rect)
    const [w, h] = await canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height] as const)
    return [rect.x + ((desktop ? 0 : Math.floor((w - 900) / 2)) + x) * rect.width / w,
      rect.y + ((desktop ? 0 : Math.floor((h - 550) / 2)) + y) * rect.height / h] as const
  }
  async function drag(x: number, y: number, dx: number, dy: number, desktop = false) {
    const from = await point(x, y, desktop), to = await point(x + dx, y + dy, desktop)
    await page.mouse.move(...from)
    await page.mouse.down()
    await page.mouse.move(...to, { steps: 4 })
    await page.mouse.up()
  }
  // An item below a scrolling viewport cannot respond to a wheel on the
  // neighboring pane. Leave the canvas before sampling to exclude hover.
  for (const [id, x, y, barX, barY, distance] of [
    ['windows', 450, 210, 620, 122, 164],
    ['inventory', 485, 207, 715, 186, 140],
    ['community', 376, 150, 830, 95, 71],
  ] as const) {
    if (id === 'community') await select(id)
    else await q('[data-scene=' + id + ']').click()
    const before = await pixels()
    await page.mouse.move(...await point(x, y))
    await ready()
    // Playwright's wheel returns before the browser delivers the event.
    // Require a repaint triggered by scrolling, not the mouseover.
    await canvas.evaluate(el => el.addEventListener('wheel', () => {
      requestAnimationFrame(() => el.setAttribute('data-wheel-handled', 'true'))
    }, { once: true }))
    await page.mouse.wheel(0, 100)
    await q('[data-wheel-handled]').waitFor()
    await canvas.evaluate(el => el.removeAttribute('data-wheel-handled'))
    assert.notEqual(await pixels(), before, id + ' wheel scroll')
    await q('[data-stage=reset]').click()
    assert.equal(await pixels(), before, id + ' reset scroll')
    await drag(barX, barY, 0, distance)
    assert.notEqual(await pixels(), before, id + ' drag thumb')
    await drag(barX, barY + distance, 0, -distance)
    assert.equal(await pixels(), before, id + ' drag back')
    if (id === 'inventory') {
      await page.mouse.click(...await point(266, 205))
      assert.notEqual(await pixels(), before, 'Hide character to see pedestal')
      await page.mouse.click(...await point(266, 205))
      assert.equal(await pixels(), before)
    }
  }
  await q('[data-scene=overview]').click()
  const fullHud = await pixels()
  assert.deepEqual(await canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height]), [1900, 1000])
  for (const [label, x, y] of [['group search', 1320, 987], ['zone', 1810, 186],
    ['target', 833, 47], ['effect rows', 208, 9]] as const) {
    await page.mouse.click(...await point(x, y, true))
    assert.notEqual(await pixels(), fullHud, label)
    await q('[data-stage=reset]').click()
    assert.equal(await pixels(), fullHud, label + ' reset')
  }
  await drag(12, 814, 0, -50, true)
  assert.notEqual(await pixels(), fullHud, 'Drag chat grip')
  await q('[data-stage=reset]').click()
  // The town example starts with no party markers; settings must still work
  // when the user turns them on and returns to the front of the radar.
  for (const [x, y] of [[1880, 20], [1769, 70], [1880, 20]] as const) {
    await page.mouse.click(...await point(x, y, true))
    await ready()
  }
  assert.notEqual(await pixels(), fullHud, 'Radar options affect the overview map')
  await q('[data-stage=reset]').click()
  await q('[data-stage=scale]').selectOption('1')
  await ready()
  await drag(460, 315, -220, -135, true)
  assert(await q('.stage-view').evaluate(el => el.scrollLeft > 200 && el.scrollTop > 120))
  assert.equal(await pixels(), fullHud, 'Panning cannot move native HUD elements')
  await q('[data-stage=scale]').selectOption('fit')
  console.log('Desktop: pan, chat grip, service strip, target, effects, zones, character and scrollbars OK')
  // Coordinates use client pixels. Requiring the scene to change after the
  // mouse leaves prevents a simple hover highlight from passing this check.
  const actions: Record<keyof typeof additional, [number, number][]> = {
    signs: [[476, 456], [450, 116], [535, 116]],
    abilities: [[25, 115]], special: [[150, 302], [927, 105]],
    community: [[794, 190], [241, 190], [110, 164], [105, 31], [131, 271]], services: [[142, 216], [142, 328], [553, 145]],
    achievements: [[88, 73]], exchange: [[845, 16], [739, 92]], olympiad: [[632, 175], [450, 386]],
    tooltips: [[176, 196], [482, 192]], npc: [[358, 214]],
    options: [[222, 113], [416, 113], [527, 113], [630, 113], [318, 113]],
    character: [[551, 110]], macros: [[238, 141]], enchant: [[211, 248]],
    augmentation: [[82, 385]], crafting: [[99, 145]], mail: [[623, 383], [451, 77]],
    trade: [[162, 101]], warehouse: [[400, 117]],
    world: [[330, 107], [565, 471], [787, 559]], rewards: [[633, 272], [31, 275]],
    extraPanels: [[295, 512]], flightBars: [[309, 250]],
  }
  for (const [id, steps] of Object.entries(actions)) {
    await select(id)
    let before = await pixels()
    for (const [x, y] of steps) {
      await page.mouse.click(...await point(x, y))
      const after = await pixels()
      assert.notEqual(after, before, id + ' ' + x + ':' + y)
      before = after
    }
    await q('[data-stage=reset]').click()
  }
  // A different frame alone is insufficient: each new group must change
  // its own art when toggled and restore the same pixels when re-enabled.
  for (const id of ['community', 'services', 'achievements', 'exchange', 'olympiad', 'special']) {
    await select(id)
    assert.equal(await q('[data-scope=server]').getAttribute('aria-pressed'), 'true')
    const on = await pixels()
    const field = q('[data-theme-group=' + id + ']')
    await field.uncheck()
    assert.notEqual(await pixels(), on, id + ' is not linked to its group')
    await field.check()
    assert.equal(await pixels(), on)
  }
  await select('exchange')
  for (const [x, y] of [[142, 193], [142, 193], [333, 405]] as const) {
    const before = await pixels()
    await page.mouse.click(...await point(x, y))
    assert.notEqual(await pixels(), before, 'Purchase path ' + x + ':' + y)
  }
  await q('[data-stage=reset]').click()
  for (const [x, y] of [[845, 16], [-128, 150], [282, 559], [498, 406]] as const) {
    const before = await pixels()
    await page.mouse.click(...await point(x, y))
    assert.notEqual(await pixels(), before, 'Registration path ' + x + ':' + y)
  }
  assert.equal(await q('dialog[open]').count(), 0, 'Sample trades never use game write dialogs')
  await select('world')
  assert.equal(await q('[data-scope=core]').getAttribute('aria-pressed'), 'true')
  const map = await pixels()
  await page.mouse.move(...await point(430, 268))
  await page.mouse.down()
  await page.mouse.move(...await point(470, 302), { steps: 4 })
  await page.mouse.up()
  assert.notEqual(await pixels(), map, 'Pan terrain')
  await q('[data-stage=reset]').click()
  assert.equal(await pixels(), map)
  // Re-run the compact layout with longer localized names. Only the settings
  // area may scroll. The selector and viewport must remain accessible.
  await q('#site-language').click()
  await q('#site-language-menu [data-value=en]').click()
  await q('html[lang=en] #theme-editor').waitFor()
  for (const [width, height] of [[390, 844], [1280, 720]] as const) {
    await page.setViewportSize({ width, height })
    for (const id of ids) {
      await select(id)
      const clipped = await q('#body, .theme-stage, .stage-view, .scene-list').evaluateAll(nodes =>
        nodes.filter(n => n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1).map(n => n.className))
      assert.deepEqual(clipped, [], width + ' ' + id)
    }
  }
  assert.deepEqual(errors, [])
  console.log('Window interactions, tabs, map panning and reset, RU/EN and compact layout OK')
} finally { await browser.close() }
