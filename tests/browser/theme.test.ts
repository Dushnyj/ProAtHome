import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { themePresets } from '../../src/theme/settings.ts'

const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
const html = resolve('dist/ProAtHome.html')

await mkdir('test-results/studio', { recursive: true })
const browser = await chromium.launch({ channel, headless: true })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1540, height: 900 } })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  page.setDefaultTimeout(15000)
  const q = (s: string) => page.locator(s)
  const shot = (name: string) => page.screenshot({ path: 'test-results/studio/theme-' + name + '.png' })
  const ready = () => q('.theme-stage[data-ready=true]').waitFor()
  const saved = () => q('#saved[data-saved=true]').waitFor({ state: 'attached' })
  const canvas = q('[data-stage=image]')
  const scene = async (name: string) => { await q('[data-scene=' + name + ']').click(); await ready() }
  const pixels = async () => {
    await ready()
    return canvas.evaluate((el: HTMLCanvasElement) => {
      const buf = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data
      let code = 0
      for (const byte of buf) code = Math.imul(31, code) + byte | 0
      return code
    })
  }
  const open = async (name: string) => {
    await q('nav [href="#home"]').click()
    await q('.mod-card[href="#' + name + '"]').click()
    await q('#enabled').waitFor()
  }
  const preset = async (key: string) => {
    await q('.theme-card:has([data-preset=' + key + '])').click()
    await saved()
    await ready()
  }
  try {
    await page.goto(pathToFileURL(html).href)
    await open('theme')
    await ready()
    const currentScene = () => q('[data-scene][aria-pressed=true]').getAttribute('data-scene')
    assert.equal(await currentScene(), 'overview')
    assert.equal(await q('.stage-background, [data-stage=bg], [data-stage=photo], [data-stage=import]').count(), 0)
    assert(!await q('#enabled').isChecked())
    assert(await q('[data-preset=standard]').isChecked())
    assert(await q('[data-preset=moon]').isEnabled())
    await scene('inventory')
    const defaultInventory = await pixels()
    await preset('moon')
    assert(!await q('#enabled').isChecked())
    assert.notEqual(await pixels(), defaultInventory, 'A disabled theme still previews the edited preset')
    await q('[data-action=undo-edit]').click()
    await saved()
    assert(await q('[data-preset=standard]').isChecked())
    assert(!await q('#enabled').isChecked())
    assert.equal(await pixels(), defaultInventory, 'Undo must refresh the inactive theme preview')
    await q('[data-stage=scale]').selectOption('2')
    const beforeSwitch = await canvas.elementHandle()
    await q('#enabled').check()
    await ready()
    assert.equal(await currentScene(), 'inventory')
    assert.equal(await q('[data-stage=scale]').inputValue(), '2')
    assert(await beforeSwitch!.evaluate(el => el.isConnected), 'Do not recreate the stage on enable')
    await q('[data-stage=scale]').selectOption('fit')
    await scene('windows')
    const nativeSize = () => canvas.evaluate((el: HTMLCanvasElement) =>
      el.width === el.clientWidth && el.height === el.clientHeight)
    assert(await nativeSize(), 'Do not resample the game desktop at native size')
    const point = async (x: number, y: number) => {
      await ready()
      const box = await canvas.boundingBox()
      assert(box)
      return [box.x + Math.floor((box.width - 900) / 2) + x, box.y + Math.floor((box.height - 550) / 2) + y] as const
    }
    const clickGame = async (x: number, y: number) => {
      await page.mouse.click(...await point(x, y))
      await page.mouse.move(0, 0)
      await ready()
    }
    const hashes = new Set<number>()
    for (const key of themePresets) {
      await preset(key)
      hashes.add(await pixels())
    }
    assert.equal(hashes.size, themePresets.length)
    await preset('moon')
    const panel = q('[data-pigment-hex=panel]')
    await panel.fill('#285654')
    await panel.press('Enter')
    await q('[data-alpha=panel]').press('ArrowLeft')
    await q('[data-theme-group=hud]').uncheck()
    await saved()
    await preset('graphite')
    assert.notEqual(await panel.inputValue(), '#285654')
    await preset('moon')
    assert.equal(await panel.inputValue(), '#285654')
    await page.reload()
    await ready()
    assert.equal(await panel.inputValue(), '#285654')
    assert.equal(await q('[data-alpha=panel]').inputValue(), '99')
    assert(!await q('[data-theme-group=hud]').isChecked())
    await q('[data-theme-reset=panel]').click()
    await q('[data-theme-reset=alpha-panel]').click()
    await q('[data-theme-group=hud]').check()
    await saved()
    await scene('windows')
    await shot('windows')
    assert.equal(await q('[data-alpha]').count(), 9)
    // An icon must actually advance on the stage, and freeze again on
    // pause. A changed play button outside the canvas is insufficient.
    const resting = await pixels()
    await q('[data-stage=play]').click()
    await page.waitForFunction((initial: number) => {
      const c = document.querySelector<HTMLCanvasElement>('canvas[data-stage=image]')!
      let sum = 0
      for (const byte of c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data)
        sum = Math.imul(31, sum) + byte | 0
      return sum !== initial
    }, resting, { polling: 120 })
    await q('[data-stage=play]').click()
    assert.equal(await q('[data-stage=play]').getAttribute('aria-pressed'), 'false')
    await q('[data-stage=reset]').click()
    assert.equal(await pixels(), resting)
    const actionIcon = async () => {
      await ready()
      return canvas.evaluate((el: HTMLCanvasElement) => {
        const x = Math.floor((el.width - 900) / 2) + 32 + 24
        const y = Math.floor((el.height - 550) / 2) + 5 + 71
        return [...el.getContext('2d')!.getImageData(x, y, 14, 14).data]
      })
    }
    const originalIcon = await actionIcon()
    await clickGame(32 + 316 - 17, 5 + 25)
    assert.notDeepEqual(await actionIcon(), originalIcon, 'Native close target')
    await q('[data-stage=reset]').click()
    assert.deepEqual(await actionIcon(), originalIcon, 'Reset window positions and visibility')
    await scene('overview')
    await shot('overview')
    // A changed overall canvas hash cannot catch a stale stock PNG pasted
    // over a themed panel. Probe each independently owned area and the
    // actual item through the clear center of the occupied auto-shot slot.
    const details = async () => {
      await ready()
      return canvas.evaluate((el: HTMLCanvasElement) => {
        const ctx = el.getContext('2d')!
        const patch = (x: number, y: number, w: number, h: number) =>
          [...ctx.getImageData(x, el.height + y, w, h).data]
        const left = Math.floor((el.width - 494) / 2)
        return {
          windows: patch(35, -185, 80, 8),
          controls: patch(5, -38, 14, 14),
          shortcuts: patch(left + 16, -220, 48, 28),
          item: patch(left + 71, -215, 18, 18),
        }
      })
    }
    const moon = await details()
    await q('[data-side=stock]').click()
    const stock = await details()
    assert.deepEqual(moon.item, stock.item, 'The preset does not recolor the item or counter')
    await q('[data-side=result]').click()
    for (const group of ['windows', 'controls', 'shortcuts'] as const) {
      const field = q('[data-theme-group=' + group + ']')
      assert.notDeepEqual(moon[group], stock[group], group + ' must follow the preset')
      await field.uncheck()
      assert.deepEqual(await details(), { ...moon, [group]: stock[group] }, group + ' changed unrelated artwork')
      await field.check()
    }
    await saved()
    assert.deepEqual(await details(), moon)
    await q('[data-side=split]').click()
    await ready()
    await q('.stage-split').press('ArrowRight')
    assert.equal(await q('.stage-split').getAttribute('aria-valuenow'), '51')
    await q('[data-side=result]').click()
    for (const s of ['radar', 'inventory', 'hud', 'controls', 'shortcuts']) {
      await scene(s)
      await shot(s)
    }
    const original = await pixels()
    await clickGame(203 + 112, 180 - 15)
    assert.notEqual(await pixels(), original, 'Pet shot picker opens above horizontal rows')
    await clickGame(203 + 112, 180 - 15)
    assert.equal(await pixels(), original, 'Pet shot picker closes')
    const rows = q('[data-stage=rows]')
    assert.equal(await rows.inputValue(), '5')
    await clickGame(203 + 7, 180 + 4 * 38 + 8)
    assert.equal(await rows.inputValue(), '4')
    await q('[data-stage=vertical]').check()
    await q('[data-stage=rows]').selectOption('5')
    const verticalShots = await pixels()
    assert.notEqual(original, verticalShots)
    await clickGame(355 - 15, 28 + 114)
    assert.notEqual(await pixels(), verticalShots, 'Pet shot picker opens left of vertical rows')
    await clickGame(355 - 15, 28 + 114)
    assert.equal(await pixels(), verticalShots)
    await scene('radar')
    const colored = await pixels()
    await clickGame(230 + 185, 183 + 20)
    assert.notEqual(await pixels(), colored, 'Radar options flip to the reverse')
    await q('[data-stage=reset]').click()
    assert.equal(await pixels(), colored)
    await q('[data-theme-group=radar]').uncheck()
    const changed = await pixels()
    assert.notEqual(changed, colored)
    await q('[data-theme-group=radar]').check()
    await saved()
    await scene('overview')
    await q('[data-stage=full]').click()
    await q('.theme-stage.large').waitFor()
    await page.keyboard.press('Escape')
    await q('.theme-stage.large').waitFor({ state: 'detached' })
    const geometry = async () => {
      await ready()
      return page.evaluate(async () => {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        const get = (s: string) => document.querySelector<HTMLElement>(s)!
        const box = get('.stage-view').getBoundingClientRect()
        const tools = get('[data-stage=scale]').getBoundingClientRect()
        const excess = (s: string) => get(s).scrollHeight - get(s).clientHeight
        return { stage: [box.x, box.y, box.width, box.height, tools.x, tools.y],
          outer: excess('#body'), inside: excess('.stage-view'), settings: excess('.theme-settings') }
      })
    }
    for (const lang of ['en', 'ru']) {
      await q('#site-language').click()
      await q('#site-language-menu [data-value=' + lang + ']').click()
      await q('html[lang=' + lang + '] #theme-editor').waitFor()
      for (const [width, height] of [[320, 568], [390, 844], [420, 850], [640, 360], [760, 850],
        [1024, 768], [1150, 600], [1280, 720], [1366, 768], [1540, 900], [1920, 1080]] as const) {
        await page.setViewportSize({ width, height })
        const label = width + '×' + height + ' ' + lang
        await scene('overview')
        const before = await geometry()
        assert.equal(before.outer, 0, 'Page scroll: ' + label)
        assert.equal(before.inside, 0, 'Fit scroll: ' + label)
        assert(before.stage[3]! > 60, 'Preview too short: ' + label + ' (' + before.stage[3] + 'px)')
        if (width >= 1280 && height >= 720) assert.equal(before.settings, 0, 'Settings scroll: ' + label)
        await scene('shortcuts')
        assert.deepEqual(await geometry(), before, 'Scene change moved the layout: ' + label)
        const clipped = await q('#body, main, #theme-editor, .theme-settings, .theme-card, .stage-head, .stage-footer, .theme-colors')
          .evaluateAll(nodes => nodes.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.className))
        assert.deepEqual(clipped, [], 'Layout at ' + width + ' ' + lang)
      }
    }
    await page.setViewportSize({ width: 320, height: 568 })
    const wide = await page.addStyleTag({ content: 'body,button,select{letter-spacing:1px!important}' })
    const narrow = await geometry()
    assert(narrow.stage[3]! > 60 && !narrow.outer && !narrow.inside, 'Compact display with wide fallback fonts')
    assert(await q('[data-side=split]').isVisible())
    assert.equal(await q('[data-side=split]').getAttribute('aria-label'), 'Сравнить')
    await page.setViewportSize({ width: 420, height: 850 })
    await scene('overview')
    const toolbar = await geometry()
    await scene('shortcuts')
    assert.deepEqual(await geometry(), toolbar, 'Wide labels must not displace zoom controls')
    await wide.evaluate(el=>el.parentNode?.removeChild(el))
    await page.setViewportSize({ width: 1540, height: 900 })
    console.log('Themes: overview, one sky, stable stage, 22 RU/EN layouts, presets, masks and reload OK')
    assert.deepEqual(errors, [])
  } catch (e) {
    await shot('failure')
    console.error((await q('body').innerText()).slice(0, 1200), errors)
    throw e
  }
} finally { await browser.close() }
