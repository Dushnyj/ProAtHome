import assert from 'node:assert/strict'
import { resetMod } from './reset-mod.ts'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, type Locator } from 'playwright'
import { markerDefaults, markerParts, markerPresets, parseMarker, type MarkerPreset } from '../../src/marker/settings.ts'

const html = resolve('dist/ProAtHome.html')

const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
await mkdir('test-results/studio', { recursive: true })
const browser = await chromium.launch({ channel, headless: true, args: ['--disable-accelerated-2d-canvas'] })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.setDefaultTimeout(15000)
  const q = (selector: string) => page.locator(selector)
  const card = q('.mod-card[href="#marker"]')
  const enabled = q('#enabled')
  const canvas = q('canvas[data-marker-image]')
  const play = q('button[data-marker-play]')
  const time = q('input[data-marker-time]')
  const preset = (key: MarkerPreset) => q('input[name=marker-preset][value=' + key + ']')
  const part = (key: string) => q('input[data-marker-part=' + key + ']')
  const slider = (key: string) => q('input[data-marker-slider=' + key + ']')
  const side = (key: 'stock' | 'result' | 'live') => q('button[data-marker-side=' + key + ']')
  const ready = () => q('#marker-editor[data-ready=true]').waitFor()
  const saved = () => q('#saved[data-saved=true]').waitFor({ state: 'attached' })
  const navigate = (id: string) => q('nav [href="#' + id + '"]').click()
  const shot = (name: string) => page.screenshot({ path: 'test-results/studio/marker-' + name + '.png' })
  async function range(input: Locator, value: number) {
    await input.evaluate((el: HTMLInputElement, n) => {
      if (el.matches(':disabled')) throw Error('Disabled slider: ' + el.outerHTML)
      el.value = String(n)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, value)
    assert.equal(await input.inputValue(), String(value))
  }
  async function choose(key: MarkerPreset) {
    await q('label.marker-card:has(input[value=' + key + '])').click()
    await ready()
    assert(await preset(key).isChecked())
  }
  // Sample an identical stopped phase, never the transient raw preview or
  // a CSS highlight on the selected preset. Compare only the actual stage.
  async function image(phase = 38) {
    await ready()
    await range(time, phase)
    await page.mouse.move(0, 0)
    await ready()
    return canvas.evaluate(async (el: HTMLCanvasElement) => {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      const bytes = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data
      const hash = await crypto.subtle.digest('SHA-256', bytes)
      return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('')
    })
  }
  try {
    await page.goto(pathToFileURL(html).href)
    await card.waitFor()
    assert.equal(await card.locator('strong').innerText(), 'Метка перемещения')
    assert.equal(await card.locator('.mod-state').innerText(), 'Выключено')
    await card.click()
    await ready()
    assert(!await enabled.isChecked())
    assert(await preset('standard').isChecked())
    assert.equal(await q('label.marker-card').count(), 16, 'Two complete desktop rows')
    for (const key of markerParts) assert(await part(key).isChecked())
    assert(await slider('brightness').isEnabled())
    await side('stock').click()
    const stock = await image()
    await side('result').click()
    assert.equal(await image(), stock)
    await shot('stock')
    const designs = new Set<string>()
    for (const key of markerPresets) {
      await choose(key)
      designs.add(await image())
    }
    assert.equal(designs.size, markerPresets.length, 'Each preset changes the rendered movement marker')
    assert(!await enabled.isChecked(), 'Picking a marker must not enable the mod')
    const candidate = await image()
    await enabled.check()
    assert.equal(await play.getAttribute('aria-pressed'), 'false', 'Keep the animation paused on enable')
    assert.equal(await image(), candidate, 'The same design is previewed before and after enabling')
    await resetMod(page)
    await q('input[name=marker-preset][value=standard]:checked').waitFor({ state: 'attached' })
    assert(await enabled.isChecked(), 'Reset must preserve the main switch')
    assert.equal(await image(), stock, 'Reset must restore the built-in reference, not the last edited style')
    await choose('orbit')
    const base = await image()
    await q('[data-marker-top]').check()
    assert.notEqual(await image(), base, 'Overhead view changes the projection')
    await choose('standard')
    await q('[data-action=undo-edit]').click()
    await ready()
    assert(await preset('orbit').isChecked() && await q('[data-marker-top]').isChecked())
    assert(await enabled.isChecked())
    await q('[data-marker-top]').uncheck()
    assert.equal(await image(), base, 'Undo must restore the selected design and its rendered layers')
    await canvas.click({ position: { x: 100, y: 120 } })
    assert.notEqual(await image(), base, 'Clicking the ground moves the marker')
    await q('[data-marker-center]').click()
    assert.equal(await image(), base, 'Center restores the displayed position')
    assert.notEqual(await image(74), base)
    await play.click()
    await q('button[data-marker-play][aria-pressed=true]').waitFor()
    await page.waitForFunction(() => document.querySelector<HTMLInputElement>('[data-marker-time]')?.value !== '74')
    await play.click()
    await q('button[data-marker-play][aria-pressed=false]').waitFor()
    assert.equal(await image(), base, 'Seeking back must reproduce the stopped frame')
    const colors = { ring: '#EDAC12', arrows: '#42E2EF', glow: '#2AE67B', flash: '#BDC2EF' }
    for (const key of markerParts) {
      const field = q('input[data-marker-hex=' + key + ']')
      await field.fill(colors[key])
      await field.press('Enter')
      await ready()
      assert.equal((await field.inputValue()).toUpperCase(), colors[key])
    }
    const colored = await image()
    assert.notEqual(colored, base)
    const sliders = { brightness: 87, size: 78, glow: 65, flash: 34 }
    for (const [key, value] of Object.entries(sliders)) await range(slider(key), value)
    const adjusted = await image()
    assert.notEqual(adjusted, colored)
    await part('arrows').uncheck()
    assert.notEqual(await image(), adjusted)
    await part('arrows').check()
    assert.equal(await image(), adjusted)
    await part('flash').uncheck()
    assert(await slider('flash').isDisabled())
    assert(await q('[data-marker-hex=flash]').isDisabled())
    await saved()
    const edited = await image()
    await side('stock').click()
    assert.equal(await image(), stock, 'Changes must not leak into Standard')
    await side('result').click()
    assert.equal(await image(), edited)
    await shot('orbit')
    await enabled.uncheck()
    await saved()
    await page.reload()
    await ready()
    assert(!await enabled.isChecked())
    assert(await preset('orbit').isChecked())
    assert.equal(await image(), edited, 'An inactive marker still previews the saved design')
    await enabled.check()
    await saved()
    assert.equal(await image(), edited, 'Disabled edits survive reload')
    for (const lang of ['en', 'ru']) {
      await q('#site-language').click()
      await q('#site-language-menu [data-value=' + lang + ']').click()
      await q('html[lang=' + lang + '] #marker-editor[data-ready=true]').waitFor()
      assert.equal(await q('main h1').innerText(), lang === 'ru' ? 'Метка перемещения' : 'Movement marker')
      const note = await q('.marker-note').innerText()
      assert.match(note, lang === 'ru' ? /купленные в игровом магазине/ : /purchased in the in-game shop/)
      assert.match(note, lang === 'ru' ? /общих текстур/ : /share these textures/)
      for (const [width, height] of [[320, 640], [390, 844], [768, 900], [960, 768], [1024, 768], [1280, 720],
        [1366, 768], [1440, 900], [1920, 930]] as const) {
        await page.setViewportSize({ width, height })
        await ready()
        const rows = await q('.marker-card').evaluateAll(cards => {
          const counts = new Map<number, number>()
          for (const card of cards) {
            const y = card.getBoundingClientRect().top
            counts.set(y, (counts.get(y) ?? 0) + 1)
          }
          return [...counts.values()]
        })
        const columns = width > 950 ? 8 : width <= 365 ? 2 : 4
        assert.deepEqual(rows, Array(16 / columns).fill(columns), lang + ' marker rows at ' + width)
        if (columns === 8) {
          const overflow = await q('#body').evaluate(el => el.scrollHeight - el.clientHeight)
          assert(overflow <= 1, lang + ' marker page overflows at ' + width + '×' + height)
        }
        const clipped = await q('#shell, header, main, #body, #marker-editor, .marker-card, .marker-note').evaluateAll(nodes =>
          nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.id || el.className))
        assert.deepEqual(clipped, [], 'Clipped ' + lang + ' marker controls at ' + width)
        if (width === 390 || width === 1366 || width === 1920) await shot(lang + '-' + width)
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await navigate('sets')
    const event = page.waitForEvent('download')
    await q('[data-action=export]').first().click()
    const json = JSON.parse(await readFile(await (await event).path(), 'utf8'))
    assert.equal(json.version, 15)
    assert.equal(json.markerEnabled, true)
    const expected = { ...markerDefaults, ...sliders, preset: 'orbit', colors, visible: { ...markerDefaults.visible, flash: false } }
    const settings = parseMarker(json.marker)
    assert.deepEqual(settings, expected, 'The exported set must describe every layer, even the disabled flash')
    await navigate('home')
    await card.locator('.mod-state.on').waitFor()
    await card.click()
    await ready()
    assert.equal(await image(), edited)
    console.log('Movement marker: stock, all presets, colors, layer switches, sliders, playback, export, reload and RU/EN widths OK')
    assert.deepEqual(errors, [])
  } catch (e) {
    await shot('failure')
    console.error((await q('body').innerText()).slice(0, 1200), errors)
    throw e
  }
} finally { await browser.close() }
