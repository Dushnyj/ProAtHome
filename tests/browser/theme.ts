import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { fixture } from './studio-fixture.ts'
import { openOlympiad } from '../../src/theme/olympiad.ts'
import { extraProfiles } from '../../src/theme/extra-profile.ts'
import { openShared } from '../../src/theme/package.ts'
import { forFile } from '../../src/theme/index.ts'
import { themeDefaults, themePresets } from '../../src/theme/settings.ts'
import { barsDefaults } from '../../src/bars/settings.ts'
import { untouchedTargets } from '../../src/targets/settings.ts'

const local = process.argv.includes('--local')
const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
const html = resolve('dist/ProAtHome.html')
const site = 'https://theme.pah.test/'
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const path = (name: string) => resolve('fixtures/local', name === 'L2UI.utx' ? 'Scryde-stock' :
  name === 'ui.ugx' ? 'Scryde-theme' : 'Scryde', 'SysTextures', name)
await mkdir('test-results/studio', { recursive: true })
// The eight-package fixture, its backups, and the previous versions exceed
// Chromium's small incognito OPFS quota. An empty path creates a disposable
// browser profile on disk, unrelated to the user's normal browser profile.
const context = await chromium.launchPersistentContext('', {
  channel, headless: true, viewport: { width: 1540, height: 900 }, offline: true,
})
try {
  if (local) await context.route(site, route => route.fulfill({ path: html, contentType: 'text/html; charset=utf-8' }))
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('request', r => { if (/^https?:/.test(r.url()) && r.url() !== site) errors.push(r.url()) })
  page.setDefaultTimeout(local ? 120000 : 15000)
  const q = (s: string) => page.locator(s)
  const shot = (name: string) => page.screenshot({ path: 'test-results/studio/theme-' + name + '.png' })
  const ready = () => q('.theme-stage[data-ready=true]').waitFor()
  const idle = () => q('#busy').waitFor({ state: 'hidden' })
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
  const confirm = () => q('dialog[open] [value=ok]').click()
  try {
    await page.goto(local ? site : pathToFileURL(html).href)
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

    if (local) {
      const ct = 'L2UI_CT1.utx', patch = 'patch.utx', skill = 'L2_SkillTime.utx', ui = 'L2UI.utx'
      const chat = 'L2UI_CH3.utx'
      const extra = ['tabs', 'community', 'olympiad'] as const
      const extraFiles = extra.map(k => extraProfiles[k].filename)
      const names = [ct, patch, skill, ui, ...extraFiles, chat]
      const files = await fixture(page)
      const before = new Map<string, string>()
      for (const name of names) {
        await files.install(path(name))
        before.set(name, digest(await readFile(path(name))))
      }
      await q('header [data-action=folder]').click()
      await q('[data-side=live]').waitFor()
      await idle()
      await open('cooldown')
      await q('#enabled').check()
      await q('label:has([data-field=style][value=outline])').click()
      await saved()
      await open('targets')
      await q('#enabled').check()
      await q('[data-state=target] [data-emblem=chevrons]').click()
      await saved()
      await open('bars')
      await q('#enabled').check()
      const bar = q('[data-bars-group=main] [data-stat=hp] [data-bar=hex]')
      await bar.fill('#3BD8B1')
      await bar.press('Enter')
      await saved()
      const settings = { ...barsDefaults, main: { ...barsDefaults.main, hp: { ...barsDefaults.main.hp, color: '#3BD8B1' } } }
      const theme = { ...themeDefaults, preset: 'moon' as const }
      const compile = async (life: boolean, themed: boolean) => {
        const base = openShared(life ? 'vitality' : 'bars', await readFile(path(life ? patch : ct)))
        return digest(base.build({ gauges: life ? null : settings, theme: themed ? theme : null }))
      }
      const expected = await compile(false, true), patchDigest = await compile(true, true)
      const chatDigest = digest(openShared('chat', await readFile(path(chat))).build({ gauges: null, theme }))
      const themedExtras = new Map<string, string>()
      for (const id of extra) {
        const name = extraProfiles[id].filename
        const data = await readFile(path(name))
        const opened = id === 'olympiad' ? await openOlympiad(data) : openShared(id, data)
        const rendered = opened.build({ gauges: null, theme })
        const hash = digest(rendered)
        assert.notEqual(hash, before.get(name), name)
        themedExtras.set(name, hash)
      }
      const targetBase = openShared('targets', await readFile(path(ui)))
      const targets = { ...untouchedTargets, target: { ...untouchedTargets.target, symbol: 'chevrons' as const } }
      const uiBoth = digest(targetBase.build({ gauges: null, targets, theme }))
      const uiOnly = digest(targetBase.build({ gauges: null, targets, theme: null }))
      assert.notEqual(uiOnly, uiBoth, 'Checkbox states are part of the shared L2UI output')
      assert.notEqual(chatDigest, before.get(chat))
      const prompt = async (list: string[]) => {
        await q('#apply').click()
        await q('dialog[open]').waitFor()
        const paths = await q('dialog[open] .target').allTextContents()
        assert.equal(paths.length, list.length)
        for (const file of list) assert(paths.some(s => s.includes(file)), file)
      }
      const apply = async () => {
        await confirm()
        await q('#apply:disabled').waitFor({ state: 'attached' })
        await idle()
      }
      await prompt(names)
      await shot('apply')
      await q('dialog [value=cancel]').click()
      for (const name of names) assert.equal(await files.hash(name), before.get(name))
      // Simulate an update to the last file while the confirmation is open.
      // No earlier package may have been written when preflight rejects the batch.
      await prompt(names)
      await files.write(Buffer.from('updating'), chat)
      await confirm()
      await q('#warning [data-package=chat] [data-action=refresh]').waitFor()
      await idle()
      assert(await q('#apply').isDisabled())
      for (const name of [skill, ui, ct, patch, ...extraFiles]) assert.equal(await files.hash(name), before.get(name))
      assert.deepEqual(await files.root(), ['SysTextures'])
      await files.install(path(chat))
      await q('#warning [data-package=chat] [data-action=refresh]').click()
      await q('#apply:enabled').waitFor()
      await idle()
      await prompt(names)
      assert.match(await q('dialog .target').filter({ hasText: ct }).innerText(), /Полоски · Темы окон/)
      assert.match(await q('dialog .target').filter({ hasText: ui }).innerText(), /Индикаторы цели · Темы окон/)
      await apply()
      assert.equal(await files.hash(ct), expected)
      assert.equal(await files.hash(patch), patchDigest)
      assert.equal(await files.hash(chat), chatDigest)
      for (const [file, hash] of themedExtras) assert.equal(await files.hash(file), hash, file)
      const uiDigest = await files.hash(ui), skillDigest = await files.hash(skill)
      assert.equal(uiDigest, uiBoth)
      assert.notEqual(uiOnly, before.get(ui))
      assert.notEqual(skillDigest, before.get(skill))
      await page.reload()
      await q('body[data-client=applied]').waitFor()
      assert(await q('#apply').isDisabled())
      await q('nav [href="#restore"]').click()
      await q('#recovery [data-action=restore-all]').waitFor()
      assert.equal(await q('.recovery-file').count(), names.length)
      assert.equal(await q('.saved-version').count(), 1)
      assert.doesNotMatch(await q('footer').innerText(), /\.utx/i)
      await q('main').screenshot({ path: 'test-results/studio/recovery-all.png' })
      await q('[data-action=restore-all]').click()
      await q('dialog[open]').waitFor()
      assert.equal(await q('dialog .target').count(), names.length)
      await q('dialog [value=cancel]').click()
      await open('theme')
      await ready()
      await q('#enabled').uncheck()
      await saved()
      // Re-select the folder with a broken, formerly managed CH3. The old
      // in-memory Deployment is gone; only the per-package journal remains.
      const backup = await page.evaluateHandle(async filename => {
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Scryde-test')
        const folder = await dir.getDirectoryHandle('SysTextures')
        const handle = await folder.getFileHandle(filename)
        const bytes = await (await handle.getFile()).arrayBuffer()
        return { handle, bytes }
      }, chat)
      await files.write(Buffer.from('updating'), chat)
      await q('header [data-action=folder]').click()
      await q('#warning [data-package=chat] [data-action=refresh]').waitFor()
      await idle()
      assert(await q('#apply').isDisabled())
      assert.match(await q('[data-side=live]').innerText(), /образцы/)
      assert.match(await q('[data-side=live]').getAttribute('title') ?? '', /L2UI_CH3\.utx/)
      await backup.evaluate(async ({ handle, bytes }) => {
        const writer = await handle.createWritable()
        await writer.write(bytes)
        await writer.close()
      })
      await backup.dispose()
      await q('#warning [data-package=chat] [data-action=refresh]').click()
      await q('#apply:enabled').waitFor()
      await idle()
      await prompt([ct, patch, chat, ui, ...extraFiles])
      await apply()
      assert.equal(await files.hash(ct), await compile(false, false))
      assert.equal(await files.hash(patch), before.get(patch))
      assert.equal(await files.hash(chat), before.get(chat))
      for (const file of extraFiles) assert.equal(await files.hash(file), before.get(file), file)
      assert.equal(await files.hash(ui), uiOnly)
      assert.equal(await files.hash(skill), skillDigest)
      await q('#enabled').check()
      await saved()
      for (const [file, hash] of [[ct, expected], [chat, chatDigest], [ui, uiBoth], ...themedExtras] as const) {
        await q('#open').setInputFiles(path(file))
        await q('body[data-client=file]').waitFor()
        await idle()
        await ready()
        await q('#theme-editor .reminder').filter({ hasText: file }).waitFor()
        const server = extra.find(k => extraProfiles[k].filename === file)
        const groups = new Set(forFile(server ?? (file === ui ? 'targets' : file === chat ? 'chat' : 'bars')).map(m => m.group))
        assert.deepEqual((await q('[data-theme-group]').evaluateAll(nodes =>
          nodes.map(n => n.getAttribute('data-theme-group')))).sort(), [...groups].sort())
        assert.equal(await q('[data-pigment=slot]').count(), Number(groups.has('shortcuts') || groups.has('inventory')))
        if (server) assert.equal(await q('[data-stage=window]').inputValue(), server === 'tabs' ? 'services' : server)
        else assert.equal(await currentScene(), 'overview')
        if (file === ui) {
          assert.equal(await q('[data-pigment=panel]').count(), 1)
          assert.equal(await q('[data-alpha]').count(), 1)
          assert.equal(await q('[data-alpha=tips]').count(), 1)
          assert.equal(await q('[data-pigment]').count(), 5)
        }
        const event = page.waitForEvent('download')
        await q('#apply').click()
        const output = await event
        assert.equal(output.suggestedFilename(), file)
        assert.equal(digest(await readFile(await output.path())), hash)
      }
      for (const name of names) assert.equal(digest(await readFile(path(name))), before.get(name))
      console.log('Global Apply: seven UTX + ui.ugx, stale and incomplete CH3 guards, shared CT1/L2UI, reload, selective rollback and per-file exports OK')
    }
    assert.deepEqual(errors, [])
  } catch (e) {
    await shot('failure')
    console.error((await q('body').innerText()).slice(0, 1200), errors)
    throw e
  }
} finally { await context.close() }
