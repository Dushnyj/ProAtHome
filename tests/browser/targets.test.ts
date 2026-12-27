import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
const html = resolve('dist/ProAtHome.html')

const states = ['normal', 'target', 'attack'] as const
type State = typeof states[number]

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
  const card = q('.mod-card[href="#targets"]')
  const section = (state: State) => q('#targets-editor [data-state=' + state + ']')
  const field = (state: State, key: string) => section(state).locator('input[data-param=' + key + ']')
  const hex = section('target').locator('[data-target-hex=color]')
  const shot = (name: string) => page.screenshot({ path: 'test-results/studio/targets-' + name + '.png' })
  const ready = () => q('#targets-editor[data-rendered=true]').waitFor()
  const saved = () => q('[data-saved=true]').first().waitFor({ state: 'attached' })
  const confirm = () => q('dialog[open] [value=ok]').click()
  const navigate = (route: string) => q('nav [href="#' + route + '"]').click()
  const sample = async (state: State) => {
    await ready()
    return section(state).locator('canvas[data-sample-kind=custom]').evaluate((canvas: HTMLCanvasElement) => {
      if (canvas.width !== 16 || canvas.height !== 16) throw Error('Expected the 16 × 16 game crop')
      return canvas.toDataURL()
    })
  }
  const images = () => Promise.all(states.map(sample))
  const choice = (state: State, key: string) => section(state).locator('[data-emblem=' + key + ']')
  const preset = choice('target', 'standard')
  const thumbnails = () => page.waitForFunction(() => document.querySelectorAll('.emblems[data-ready=true]').length === 3)
  const tile = async (state: State, key: string) => {
    await thumbnails()
    return choice(state, key).locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  }
  const imageFile = async (mimeType: string, transparent = false) => {
    const data = await page.evaluate(({ mimeType, transparent }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 129
      canvas.height = 63
      const ctx = canvas.getContext('2d')!
      if (!transparent) {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(6, 9, 96, 14)
        ctx.fillRect(6, 9, 14, 36)
        ctx.fillStyle = '#ff9922'
        ctx.fillRect(74, 24, 28, 21)
      }
      return canvas.toDataURL(mimeType).split(',')[1]!
    }, { mimeType, transparent })
    return { name: 'mark.' + mimeType.split('/')[1], mimeType, buffer: Buffer.from(data, 'base64') }
  }
  const upload = (state: State) => section(state).locator('[data-import-icon]')
  const standard = () => Promise.all(states.map(state => tile(state, 'standard')))
  const language = async (value: string) => {
    await q('#site-language').click()
    await q('#site-language-menu [data-value=' + value + ']').click()
    await q('html[lang=' + value + '] #targets-editor[data-rendered=true]').waitFor()
  }
  const width = async (width: number, height = 844) => {
    await page.setViewportSize({ width, height })
    const clipped = await q('#shell, header, main, #body, #targets-editor, #targets-editor [data-state]').evaluateAll(nodes =>
      nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.id || node.className))
    assert.deepEqual(clipped, [], 'Overflow at ' + width + ': ' + clipped.join(', '))
    const overflow = await q('.emblem-options label:not([hidden]), .emblem-upload:visible').evaluateAll(nodes =>
      nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.textContent?.trim()))
    assert.deepEqual(overflow, [], 'Clipped icon labels at ' + width)
  }
  const customize = async (key: string, value: string) => {
    await field('target', key).evaluate((el: HTMLInputElement, next) => {
      el.value = next
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, value)
    assert.equal(await field('target', key).inputValue(), value)
  }
  try {
    await page.goto(pathToFileURL(html).href)
    await card.waitFor()
    assert.equal(await card.locator('strong').textContent(), 'Индикаторы цели')
    assert.equal(await card.locator('.mod-state').textContent(), 'Выключено')
    await shot('home')
    await card.click()
    await ready()
    assert.equal(await preset.count(), 1)
    assert.equal(await preset.innerText(), 'Стандартно')
    assert.equal(await q('#targets-editor [data-state]').count(), 3)
    assert(!await q('#enabled').isChecked())
    for (const state of states) {
      assert(await field(state, 'visible').isChecked())
      assert(await field(state, 'visible').isEnabled())
      assert.equal(await field(state, 'size').inputValue(), '16')
      assert.equal(await field(state, 'opacity').inputValue(), '100')
    }
    const original = await images()
    assert.equal(new Set(original).size, 3)
    assert.deepEqual(await standard(), original)
    assert.equal(await q('.emblem-options label:not([hidden]) input').count(), 33)
    assert.equal(await q('#targets-editor [data-param=glow]').count(), 0)
    await shot('standard')
    await choice('target', 'star').click()
    await saved()
    assert(!await q('#enabled').isChecked())
    assert.equal(await sample('target'), await tile('target', 'star'))
    await q('[data-action=undo-edit]').click()
    assert.deepEqual(await images(), original)
    assert(!await q('#enabled').isChecked())
    await q('#enabled').check()
    await thumbnails()
    for (const [i, state] of states.entries()) {
      const designs = ['crystal', 'chevrons', 'star', 'crescent', 'reticle', 'wing', 'crown', 'flame', 'shield', 'skull']
      const shapes = new Set<string>()
      for (const key of designs) {
        const expected = await tile(state, key)
        shapes.add(expected)
        await choice(state, key).click()
        const actual = await images()
        assert.deepEqual(actual, original.map((v, j) => j === i ? expected : v))
      }
      assert.equal(shapes.size, 10)
      await section(state).locator('[data-reset-indicator]').click()
    }
    await choice('normal', 'wing').click()
    await choice('target', 'crystal').click()
    await choice('attack', 'skull').click()
    await ready()
    await shot('symbols')
    for (const state of states) await section(state).locator('[data-reset-indicator]').click()
    for (const mime of ['image/jpeg', 'image/webp', 'image/png']) {
      await upload('target').setInputFiles(await imageFile(mime))
      await choice('target', 'custom').locator('input:checked').waitFor({ state: 'attached' })
      await section('target').locator('.emblems:not([aria-busy])').waitFor()
      assert.equal(await sample('target'), await tile('target', 'custom'))
      assert.equal(await sample('normal'), original[0])
      assert.equal(await sample('attack'), original[2])
    }
    const uploaded = await sample('target')
    assert.notEqual(uploaded, original[1])
    await saved()
    await page.reload()
    await ready()
    assert.equal(await sample('target'), uploaded)
    await choice('target', 'crystal').click()
    assert.notEqual(await sample('target'), uploaded)
    await choice('target', 'custom').click()
    assert.equal(await sample('target'), uploaded)
    await upload('target').setInputFiles(await imageFile('image/png', true))
    await q('#notice:not([hidden])').waitFor()
    assert.equal(await sample('target'), uploaded)
    await q('[data-action=dismiss]').click()
    await section('target').locator('[data-remove]').click()
    assert.equal(await sample('target'), original[1])
    assert(await choice('target', 'custom').isHidden())
    console.log('Per-state shapes, PNG, JPEG, WebP, empty alpha rejection, replacement, selection and reload OK')
    await preset.click()
    assert(await preset.locator('input').isChecked())
    await q('#target-name').fill('Luna <3')
    assert.deepEqual(await q('#targets-editor [data-name]').allTextContents(), Array(6).fill('Luna <3'))
    await q('[data-scale="2"]').click()
    assert.equal(await q('#targets-editor').getAttribute('data-zoom'), '2')
    assert.deepEqual(await images(), original)
    await hex.fill('79bfff')
    await hex.press('Tab')
    assert.equal((await field('target', 'color').inputValue()).toUpperCase(), '#79BFFF')
    assert.notEqual(await sample('target'), original[1])
    await section('target').locator('[data-original-color]').click()
    assert.equal(await sample('target'), original[1])
    await hex.fill('#79BFFF')
    await hex.press('Tab')
    await customize('size', '12')
    await customize('opacity', '74')
    await customize('stroke', '1')
    await customize('strokeColor', '#5e1540')
    const recolored = await sample('target')
    assert.notEqual(recolored, original[1])
    assert.equal(await sample('normal'), original[0])
    assert.equal(await sample('attack'), original[2])
    await field('attack', 'size').press('Home')
    assert.notEqual(await sample('attack'), original[2])
    await section('attack').locator('[data-reset-indicator]').click()
    assert.equal(await sample('attack'), original[2])
    assert.equal(await sample('target'), recolored)
    await field('normal', 'visible').uncheck()
    assert(await field('normal', 'color').isDisabled())
    assert.notEqual(await sample('normal'), original[0])
    const edited = await images()
    assert.equal(await tile('target', 'standard'), edited[1])
    assert(await preset.locator('input').isChecked())
    await saved()
    await shot('custom')
    await language('en')
    assert.equal(await q('h1').textContent(), 'Target indicators')
    assert.equal(await preset.innerText(), 'Default')
    assert.deepEqual(await q('#targets-editor [data-name]').allTextContents(), Array(6).fill('Luna <3'))
    assert.deepEqual(await images(), edited)
    await shot('en')
    for (const size of [320, 390, 766, 1024, 1280]) await width(size)
    await language('ru')
    for (const size of [320, 390, 615, 765, 766, 990, 1111, 1240, 1280, 1920]) {
      await width(size, size === 1280 ? 720 : 844)
      if ([320, 390, 1280, 1920].includes(size)) await shot(String(size))
    }
    await width(1440, 900)
    await q('[data-scale="1"]').click()
    assert.equal(await q('#targets-editor').getAttribute('data-zoom'), '1')
    await q('#enabled').uncheck()
    await saved()
    assert.deepEqual(await images(), edited)
    assert(await field('target', 'size').isEnabled())
    await page.reload()
    await ready()
    assert(!await q('#enabled').isChecked())
    assert.deepEqual(await images(), edited)
    await q('#enabled').check()
    assert.deepEqual(await images(), edited)
    assert.equal(await field('target', 'opacity').inputValue(), '74')
    assert.equal(await field('target', 'strokeColor').inputValue(), '#5e1540')
    assert(!await field('normal', 'visible').isChecked())
    await saved()
    await navigate('sets')
    await q('[data-action=create]').click()
    await q('dialog input').fill('Без индикаторов')
    await confirm()
    await q('[data-action=compare]:enabled').click()
    await q('dialog #diff').waitFor()
    assert.match(await q('#diff').innerText(), /#79bfff/i)
    await shot('compare')
    await confirm()
    await q('#sets-list article').filter({ hasText: 'Без индикаторов' }).locator('[data-action=delete]').click()
    await confirm()
    await page.waitForFunction(() => document.querySelectorAll('#sets-list article').length === 1)
    await saved()
    await navigate('home')
    await card.locator('.mod-state.on').waitFor()
    assert.equal(await q('[href="#cooldown"] .mod-state').textContent(), 'Выключено')
    await card.click()
    assert.deepEqual(await images(), edited)
    console.log('Target indicators: three separate states, one-state reset, languages, widths, reload and set comparison OK')
    assert.deepEqual(errors, [])
  } catch (e) {
    await shot('failure')
    console.error((await q('body').innerText()).slice(0, 1000), errors)
    throw e
  }
} finally { await browser.close() }
