import assert from 'node:assert/strict'
import { resetMod } from './reset-mod.ts'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
const html = resolve('dist/ProAtHome.html')

await mkdir('test-results/studio', { recursive: true })
const browser = await chromium.launch({ channel, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, offline: true })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.setDefaultTimeout(15000)
  const q = (selector: string) => page.locator(selector)
  const card = q('.mod-card[href="#bars"]')
  const hp = (group = 'main') => q('[data-bars-group=' + group + '] [data-stat=hp]')
  const field = (key: string, group?: string) => hp(group).locator('input[data-bar=' + key + ']')
  const link = q('[data-bars-group=party] input[data-link]')
  const vitality = q('[data-stat=vitality]')
  const tint = '#33F3AE'
  const ready = () => q('[data-bars-preview][data-ready=true]').waitFor()
  const saved = () => q('#saved[data-saved=true]').waitFor({ state: 'attached' })
  const shot = (name: string) => page.screenshot({ path: 'test-results/studio/bars-' + name + '.png' })
  const player = async () => {
    await ready()
    return q('[data-bars-preview] canvas[data-window=player]').last().evaluate((c: HTMLCanvasElement) => c.toDataURL())
  }
  const examples = async () => {
    await ready()
    return q('canvas[data-window]').evaluateAll(nodes => Object.fromEntries(nodes.map(el => {
      const canvas = el as HTMLCanvasElement
      return [canvas.dataset.window!, canvas.toDataURL()]
    })))
  }
  const color = async (value: string, group?: string) => {
    await field('hex', group).fill(value)
    await field('hex', group).press('Enter')
    assert.equal((await field('color', group).inputValue()).toUpperCase(), value)
    await saved()
  }
  const tintVitality = async () => {
    const hex = vitality.locator('input[data-bar=hex]')
    await hex.fill(tint)
    await hex.press('Enter')
    await saved()
    await ready()
  }
  try {
    await page.goto(pathToFileURL(html).href)
    await card.click()
    const original = await player()
    const stock = await examples()
    assert(!await q('#enabled').isChecked())
    for (const [side, height] of [['after', 92], ['before', 58]] as const) {
      await q('[data-details=' + side + ']').click()
      await ready()
      assert.deepEqual(await q('[data-details] canvas').evaluateAll(nodes =>
        nodes.map(n => (n as HTMLCanvasElement).height)), [height, height])
    }
    await q('[data-vitality-level]').selectOption('0')
    assert.notEqual(await player(), original)
    await q('[data-vitality-level]').selectOption('4')
    assert.deepEqual(await examples(), stock)
    assert(await link.isChecked())
    await tintVitality()
    assert(!await q('#enabled').isChecked())
    const recolored = await examples()
    assert.notEqual(recolored.player, original)
    assert.deepEqual({ ...recolored, player: original }, stock)
    await q('[data-action=undo-edit]').click()
    assert.deepEqual(await examples(), stock)
    assert(!await q('#enabled').isChecked())
    await color('#12D67A')
    assert.notEqual(await player(), original)
    assert(!await q('#enabled').isChecked())
    await q('#enabled').check()
    await ready()
    assert.equal(await field('color').inputValue(), '#12d67a')
    await field('brightness').press('ArrowLeft')
    await field('opacity').press('ArrowLeft')
    await field('flat').check()
    await saved()
    const changed = await player()
    const linked = await examples()
    assert.deepEqual(Object.keys(linked), ['player', 'target', 'pet', 'party', 'compact'])
    for (const id of Object.keys(linked)) assert.notEqual(linked[id], stock[id], 'No linked HP change in ' + id)
    assert.notEqual(changed, original)
    await link.uncheck()
    await color('#EDA930', 'party')
    const unlinked = await examples()
    assert.notEqual(unlinked.party, linked.party)
    assert.deepEqual({ ...unlinked, party: linked.party }, linked)
    await link.check()
    assert.deepEqual(await examples(), linked)
    await hp('party').waitFor({ state: 'hidden' })
    await link.uncheck()
    await saved()
    await page.reload()
    await ready()
    assert(!await link.isChecked())
    assert.equal(await field('color', 'party').inputValue(), '#eda930')
    assert(await field('flat').isChecked())
    assert(Number(await field('brightness').inputValue()) < 100)
    assert(Number(await field('opacity').inputValue()) < 100)
    assert.equal(await player(), changed, 'Party customizations affected the main gauges')
    for (const width of [1440, 320, 1024]) {
      await page.setViewportSize({ width, height: 900 })
      const clipped = await q('#shell, #body, main, [data-bars-preview], [data-bars-group]').evaluateAll(nodes =>
        nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.id || node.className))
      assert.deepEqual(clipped, [], 'Overflow at ' + width)
      await shot(String(width))
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await hp().locator('button[data-reset-bar]').click()
    assert.equal(await player(), original)
    assert.equal(await field('color', 'party').inputValue(), '#eda930')
    await resetMod(page)
    assert(await q('#enabled').isChecked())
    await ready()
    assert(await link.isChecked())
    assert.equal(await player(), original)
    console.log('Bars: live editing, independent party colors, linking, reload, reset and layouts OK')
    assert.deepEqual(errors, [])
  } catch (error) {
    await shot('failure')
    console.error((await q('body').innerText()).slice(0, 1200), errors)
    throw error
  }
} finally { await browser.close() }
