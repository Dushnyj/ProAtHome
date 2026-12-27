import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { openBars } from '../../src/bars/index.ts'
import { filename } from '../../src/bars/profile.ts'
import { barDefaults, barsDefaults } from '../../src/bars/settings.ts'
import { filename as patch, openVitality } from '../../src/bars/vitality.ts'
import { fixture } from './studio-fixture.ts'

const local = process.argv.includes('--local')
const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
const html = resolve('dist/ProAtHome.html')
const site = 'https://bars.pah.test/'
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

await mkdir('test-results/studio', { recursive: true })
const browser = await chromium.launch({ channel, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, offline: true })
  if (local) await context.route(site, route => route.fulfill({ path: html, contentType: 'text/html; charset=utf-8' }))
  const page = await context.newPage()
  const errors: string[] = []
  page.on('request', r => { if (/^https?:/.test(r.url()) && r.url() !== site) errors.push(r.url()) })
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.setDefaultTimeout(local ? 45000 : 15000)
  const q = (selector: string) => page.locator(selector)
  const card = q('.mod-card[href="#bars"]')
  const hp = (group = 'main') => q('[data-bars-group=' + group + '] [data-stat=hp]')
  const field = (key: string, group?: string) => hp(group).locator('input[data-bar=' + key + ']')
  const link = q('[data-bars-group=party] input[data-link]')
  const vitality = q('[data-stat=vitality]')
  const tint = '#33F3AE'
  const ready = () => q('[data-bars-preview][data-ready=true]').waitFor()
  const idle = () => q('#busy').waitFor({ state: 'hidden' })
  const saved = () => q('#saved[data-saved=true]').waitFor({ state: 'attached' })
  const confirm = () => q('dialog[open] [value=ok]').click()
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
    await page.goto(local ? site : pathToFileURL(html).href)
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
    await q('[data-action=reset]').click()
    await confirm()
    await q('[data-action=reset]:disabled').waitFor()
    assert(await q('#enabled').isChecked())
    await ready()
    assert(await link.isChecked())
    assert.equal(await player(), original)
    console.log('Bars: live editing, independent party colors, linking, reload, reset and layouts OK')

    if (local) {
      const file = resolve('fixtures/local/Scryde/SysTextures', filename)
      const source = await readFile(file)
      const before = digest(source)
      const hpColor = '#3BD8B1'
      const settings = { ...barsDefaults, main: { ...barsDefaults.main, hp: { ...barsDefaults.main.hp, color: hpColor } } }
      const expected = openBars(source).preview(settings)
      await color(hpColor)
      await q('#open').setInputFiles(file)
      await q('body[data-client=file]').waitFor()
      await idle()
      const download = page.waitForEvent('download')
      await q('#apply').click()
      const copy = await download
      assert.equal(copy.suggestedFilename(), filename)
      const output = await readFile(await copy.path())
      const after = digest(output)
      assert.notEqual(after, before)
      assert.deepEqual(openBars(output).preview(null), expected)

      // Use a browser File rather than serializing this 80 MB UTX through JSON.
      // Only the isolated profile's OPFS is writable by the simulated picker.
      const opfs = await fixture(page)
      const installFixture = (path = file) => opfs.install(path)
      await installFixture()
      await q('header [data-action=folder]').click()
      await q('#apply:enabled').waitFor()
      await idle()
      assert.equal(await opfs.hash(filename), before)
      const write = async (selector: string, hash: string, name = filename) => {
        await q(selector).click()
        await q('dialog[open] .target').waitFor()
        const paths = await q('dialog .target').allTextContents()
        assert.equal(paths.length, 1)
        assert(paths[0]!.includes(name))
        await confirm()
        await q(selector + ':enabled').waitFor({ state: 'detached' })
        await idle()
        assert.equal(await opfs.hash(name), hash)
      }
      await write('#apply', after)
      await page.reload()
      await q('body[data-client=applied]').waitFor()
      await ready()
      assert(await q('#apply').isDisabled())
      assert.equal(await q('[data-before=player]').evaluate((el: HTMLCanvasElement) => el.toDataURL()), await player())
      await installFixture()
      await page.reload()
      await q('body[data-client=reset]').waitFor()
      assert.equal(await opfs.hash(filename), before)
      await write('[data-action=repeat]', after)
      await q('nav [href="#restore"]').click()
      await write('[data-package=bars] [data-action=undo]', before)
      await q('nav [href="#home"]').click()
      await card.click()
      await write('#apply', after)
      await q('nav [href="#restore"]').click()
      await write('[data-package=bars] [data-action=restore]', before)
      console.log('Bars: standalone SDK match, isolated L2UI_CT1 apply, reload, launcher reset, reapply, undo and restore OK')

      const patchFile = resolve('fixtures/local/Scryde/SysTextures', patch)
      const patchSource = await readFile(patchFile)
      const initial = digest(patchSource)
      const painted = digest(await openVitality(patchSource).build({ ...barDefaults, color: tint }))
      assert.notEqual(painted, initial)
      await installFixture(patchFile)
      await page.reload()
      await q('nav [href="#home"]').click()
      await card.click()
      await idle()
      await ready()
      await tintVitality()
      await q('#apply').click()
      const paths = await q('dialog[open] .target').allTextContents()
      assert.equal(paths.length, 2)
      for (const name of [filename, patch]) assert(paths.some(path => path.includes(name)))
      await q('dialog [value=cancel]').click()
      await idle()
      assert.equal(await opfs.hash(filename), before)
      assert.equal(await opfs.hash(patch), initial)
      await q('#apply').click()
      await confirm()
      await q('#apply:enabled').waitFor({ state: 'detached' })
      await idle()
      assert.equal(await opfs.hash(filename), after)
      assert.equal(await opfs.hash(patch), painted)
      await page.reload()
      await q('body[data-client=applied]').waitFor()
      await ready()
      assert.equal(await vitality.locator('[data-bar=color]').inputValue(), tint.toLowerCase())
      assert(await q('#apply').isDisabled())
      await vitality.locator('[data-reset-bar]').click()
      await write('#apply', initial, patch)
      assert.equal(await opfs.hash(filename), after)
      await tintVitality()
      await write('#apply', painted, patch)
      await q('nav [href="#restore"]').click()
      await write('[data-package=vitality] [data-action=restore]', initial, patch)
      assert.equal(await opfs.hash(filename), after)
      await q('#open').setInputFiles(patchFile)
      await q('body[data-client=file]').waitFor()
      await idle()
      await ready()
      assert.equal(await hp().count(), 0)
      const patchDownload = page.waitForEvent('download')
      await q('#apply').click()
      const patchCopy = await patchDownload
      assert.equal(patchCopy.suggestedFilename(), patch)
      assert.equal(digest(await readFile(await patchCopy.path())), painted)
      assert.equal(digest(await readFile(file)), before)
      assert.equal(digest(await readFile(patchFile)), initial)
      console.log('Vitality: both packages, cancel, reload, patch-only write, restore and standalone SDK match OK')
    }
    assert.deepEqual(errors, [])
  } catch (error) {
    await shot('failure')
    console.error((await q('body').innerText()).slice(0, 1200), errors)
    throw error
  }
} finally { await browser.close() }
