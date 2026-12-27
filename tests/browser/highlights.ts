import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { studioTracks, presetsFor, type StudioTrack, type Preset } from '../../src/highlight/settings.ts'
import { highlightProfile } from '../../src/highlight/profile.ts'
import { shortcutLayout } from '../../tools/studio/game-geometry.ts'
import { origin } from '../../tools/studio/scene-layout.ts'

const browser = await chromium.launch({ channel: process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium') })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  page.setDefaultTimeout(7500)
  await mkdir('test-results/highlights', { recursive: true })
  const q = (s: string) => page.locator(s)
  const ready = () => q('#highlights-editor[data-ready=true]').waitFor()
  const saved = () => q('#saved[data-saved=true]').waitFor({ state: 'attached' })
  const enabled = q('#enabled')
  const trackSwitch = (k: StudioTrack) => q('[data-hl-enable=' + k + ']')
  const channel = async (k: StudioTrack) => { await q('[data-hl-track=' + k + ']').click(); await ready() }
  const choose = async (id: Preset) => {
    await q('.hl-preset:has(input[value=' + id + '])').click()
    await page.mouse.move(0,0)
    await ready()
  }
  const seek = async (n: number) => {
    await q('[data-hl-time]').evaluate((el: HTMLInputElement, frame) => {
      el.value = String(frame)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, n)
    await ready()
  }
  const pixels = async (attr = 'detail=after') => {
    await ready()
    return q('canvas[data-hl-' + attr + ']').evaluate((c: HTMLCanvasElement) => c.toDataURL())
  }
  const gridPixels = async (track: StudioTrack) => {
    await ready()
    await q('#hl-settings[data-track=' + track + '][aria-busy=false]').waitFor()
    return q('canvas[data-hl-thumb]').evaluateAll((nodes: HTMLCanvasElement[]) =>
      Object.fromEntries(nodes.map(c => [c.dataset.hlThumb!, c.toDataURL()])))
  }
  async function shot(name: string) {
    await page.mouse.move(0,0)
    await ready()
    await page.screenshot({path: 'test-results/highlights/' + name + '.png'})
  }
  await page.goto(pathToFileURL(resolve('dist/ProAtHome.html')).href)
  await q('a.mod-card[href="#highlights"]').click()
  await ready()
  assert(!await enabled.isChecked())
  assert.deepEqual(await q('[data-hl-track] strong').allTextContents(), ['Активные умения', 'Автозаряды', 'Активация заряда'])
  for (const k of studioTracks) assert(!await trackSwitch(k).isChecked() && await trackSwitch(k).isEnabled())
  const firstGrid = await gridPixels('silver')
  await seek(9)
  assert.notDeepEqual(await gridPixels('silver'), firstGrid, 'Inactive edits must still have animated previews')
  await choose('glint')
  await saved()
  assert(await trackSwitch('silver').isChecked())
  assert(!await enabled.isChecked(), 'Choosing a track preset must not enable the whole mod')
  await q('[data-action=undo-edit]').click()
  await saved()
  assert(!await trackSwitch('silver').isChecked())
  assert(!await enabled.isChecked())
  await enabled.check()
  const frame = q('[data-hl-time]')
  // Reduced motion starts paused. A manual seek must advance every option
  // without hovering or first enabling the individual track.
  assert.equal(await q('[data-hl-play]').getAttribute('aria-pressed'), 'false')
  let choices = 0
  for (const track of studioTracks) {
    // Isolate the burst itself from the independently customized layer
    // under it. A stock burst on a customized shot is not a stock slot.
    if (track === 'flash') await trackSwitch('shot').uncheck()
    await channel(track)
    if (track === 'flash') await q('[data-hl-active]').uncheck()
    const { count } = highlightProfile[track]
    assert.equal(await frame.getAttribute('max'), String(count - 1))
    assert.equal(await q('.hl-preset').count(), presetsFor(track).length)
    const phases: Record<string, string>[] = []
    for (let i = 0; i < count; i++) {
      await seek(i)
      phases.push(await gridPixels(track))
    }
    for (const id of presetsFor(track)) {
      const variants = new Set(phases.map(p => p[id]))
      if (id === 'standard') assert(variants.size > 1)
      else if (id === 'off') assert.equal(variants.size, 1)
      else if (track === 'flash') {
        assert.equal(variants.size, count - 1, 'Expected eight distinct phases plus the clear frame for ' + id)
        assert.equal(phases[0]![id], phases[0]!.off)
        assert.equal(phases.at(-1)![id], phases[0]!.off)
      } else assert.equal(variants.size, count, 'Unexpected thumbnail motion: ' + track + '/' + id)
    }
    await seek(0)
    assert.deepEqual(await gridPixels(track), phases[0], 'Thumbnail grid did not return to the paused frame')
    // Play across the wrap as well. The paused images must be the same as
    // seeking to that phase, regardless of which animation frame Edge paints.
    await seek(count - 2)
    await q('[data-hl-play]').click()
    await page.waitForFunction(() => document.querySelector<HTMLInputElement>('[data-hl-time]')!.valueAsNumber < 4)
    await q('[data-hl-play]').click()
    assert.deepEqual(await gridPixels(track), phases[Number(await frame.inputValue())], 'Grid drifted from playback')
    console.log(track + ': all thumbnail frames, pause, playback across wrap and seek OK')
    if (track !== 'silver') {
      // Sample replacement must also refresh the unanimated "off" cell.
      await seek(4)
      const sample = q('[data-hl-example]')
      const first = await sample.inputValue()
      await sample.selectOption(first === '4' ? '5' : '4')
      const switched = await gridPixels(track)
      for (const id of presetsFor(track)) assert.notEqual(switched[id], phases[4]![id], 'Stale icon: ' + track + '/' + id)
      await sample.selectOption(first)
      assert.deepEqual(await gridPixels(track), phases[4])
      // Abandon requests while the old grid is still being populated:
      // shots and bursts share the glint key, not its schema or frame size.
      if (track === 'flash') {
        await page.evaluate(() => {
          for (const id of ['shot', 'silver', 'shot', 'flash']) {
            document.querySelector<HTMLButtonElement>('[data-hl-track=' + id + ']')!.click()
          }
        })
        await seek(4)
        assert.deepEqual(await gridPixels(track), phases[4], 'An old track replaced the burst samples')
      }
    }
    const images = new Set<string>()
    for (const preset of presetsFor(track)) {
      await choose(preset)
      await seek(4)
      if (preset !== 'standard' && preset !== 'off') {
        const direct = await q('[data-hl-color]').evaluateAll((fields: HTMLInputElement[]) =>
          fields.length > 0 && fields.every(field => field.type === 'color' && !field.hasAttribute('list')))
        assert(direct, track + '/' + preset + ' should open the full color picker without a swatch list')
      }
      if (preset === 'outline') assert(await q('[data-hl-hex=accent]').isVisible())
      assert(await trackSwitch(track).isChecked())
      const image = await pixels()
      if (preset === 'standard') assert(image === await pixels('detail=before'), track + ' stock comparison')
      if (track !== 'silver') {
        // Include the native panel, counter and the complete effect, even
        // the 64px spill beyond the selected slot. No fuzzy pixel threshold.
        const sameSlot = await q('[data-hl-thumb=' + preset + ']').evaluate((thumb: HTMLCanvasElement) => {
          const result = document.querySelector<HTMLCanvasElement>('[data-hl-detail=after]')!
          return thumb.toDataURL() === result.toDataURL()
        })
        assert(sameSlot, track + '/' + preset + ' mismatched charge icon or 99+ counter')
      }
      assert(!images.has(image), track + ' duplicate ' + preset)
      images.add(image)
    }
    choices += images.size
  }
  assert.equal(choices, 32)
  console.log('Highlights: three visible tracks, 32 choices and default-off state OK')
  await channel('silver')
  await choose('glint')
  await seek(5)
  const untouched = await pixels('detail=before')
  const originalGrid = await gridPixels('silver')
  const hex = q('[data-hl-hex=color]')
  await hex.fill('#4ACEB4')
  await hex.press('Enter')
  await ready()
  assert(untouched === await pixels('detail=before'))
  const recolored = await gridPixels('silver')
  assert.notEqual(recolored.glint, originalGrid.glint, 'The glint thumbnail did not use the chosen color')
  await q('[data-hl-color=color]').evaluate((el: HTMLInputElement) => {
    for (const color of ['#ff0000', '#3344ee', '#4aceb4']) {
      el.value = color
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })
  await seek(9)
  await seek(5)
  assert.deepEqual(await gridPixels('silver'), recolored, 'An obsolete palette replaced the current thumbnail')
  const slider = q('[data-hl-param=opacity]')
  await slider.evaluate((el: HTMLInputElement) => {
    for (let i = 12; i <= 87; i++) {
      el.value = String(i)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })
  await seek(5)
  const customized = await pixels()
  await choose('corners')
  await choose('glint')
  assert.equal(await hex.inputValue(), '#4ACEB4')
  assert.equal(await slider.inputValue(), '87')
  assert(customized === await pixels(), 'A quick edit or another preset replaced the selected style')
  await shot('skills')
  await trackSwitch('silver').uncheck()
  assert(untouched === await pixels(), 'Track off must show the unmodified slot')
  await trackSwitch('silver').check()
  assert(customized === await pixels())
  const panel = await pixels('panel')
  await q('[data-hl-slot=f1]').click()
  assert(!await q('[data-hl-active]').isChecked())
  assert(panel !== await pixels('panel'))
  await q('[data-hl-slot=f1]').click()
  assert(panel === await pixels('panel'))
  // Use the rendered result as well as the active section: F3 and F4 used
  // to share a different texture series, even with the same skill labels.
  for (const slot of [3, 4]) {
    await q('[data-hl-slot=f' + slot + ']').click()
    await ready()
    assert.equal(await q('#hl-settings').getAttribute('data-track'), 'silver')
    assert.equal(await q('[data-hl-example]').inputValue(), String(slot - 1))
    assert(await hex.isVisible())
    assert.equal(await hex.inputValue(), '#4ACEB4')
    await q('[data-hl-active]').check()
    const active = await pixels()
    await trackSwitch('silver').uncheck()
    assert(active !== await pixels(), 'F' + slot + ' did not follow the skill highlight switch')
    assert(await pixels() === await pixels('detail=before'))
    await trackSwitch('silver').check()
    assert(active === await pixels())
  }
  await q('[data-hl-example]').selectOption('1')
  await ready()
  assert.equal(await q('#hl-settings').getAttribute('data-track'), 'silver')
  await q('[data-hl-zoom]').selectOption('2')
  await ready()
  assert.equal(await q('[data-hl-detail=after]').evaluate(c => c.clientWidth), 68)
  await q('[data-hl-slot=shot1]').click()
  await choose('comet')
  await seek(4)
  const moving = await pixels('panel')
  await seek(6)
  assert(moving !== await pixels('panel'), 'Decoded DXT3 bar is frozen')
  await q('[data-hl-side=split]').click()
  const split = q('.hl-divider')
  await split.press('Home')
  const result = await pixels('panel')
  await split.press('End')
  const original = await pixels('panel')
  assert(result !== original)
  await q('[data-hl-side=stock]').click()
  assert(original === await pixels('panel'))
  await q('[data-hl-side=result]').click()
  assert(result === await pixels('panel'))
  await q('[data-hl-vertical]').check()
  await q('[data-hl-rows]').selectOption('5')
  assert(result !== await pixels('panel'))
  await shot('vertical-panel')
  await q('[data-hl-home]').click()
  await channel('flash')
  await choose('ring')
  await q('[data-hl-active]').check()
  for (const index of [0, 3, 5, 9]) {
    await seek(index)
    const withShot = await gridPixels('flash')
    assert.equal(withShot.ring, await pixels(), 'Active shot and burst should have independent clocks: ' + index)
    if (index === 0 || index === 9) assert.equal(withShot.off, withShot.ring)
  }
  await q('[data-hl-active]').uncheck()
  await seek(0)
  const clear = await pixels()
  await seek(4)
  assert(clear !== await pixels())
  await q('[data-hl-param=opacity]').press('ArrowLeft')
  await ready()
  assert.equal(await frame.inputValue(), '4', 'Editing a burst should preserve the paused frame')
  assert.equal(await q('[data-hl-play]').getAttribute('aria-pressed'), 'false')
  assert(!await q('[data-hl-active]').isChecked(), 'Editing a burst must not turn on the shot overlay')
  await shot('installation')
  await q('[data-hl-load]').click()
  await q('[data-hl-play][aria-pressed=false]').waitFor()
  assert.equal(await frame.inputValue(), '9')
  assert(clear === await pixels(), 'Flash did not end on the clear frame')
  await channel('silver')
  await enabled.uncheck()
  await saved()
  await page.reload()
  await ready()
  assert(!await enabled.isChecked())
  await channel('silver')
  await seek(5)
  assert(customized === await pixels(), 'Disabled highlights must show the saved variant')
  await enabled.check()
  await saved()
  await channel('silver')
  await seek(5)
  assert(customized === await pixels(), 'Edited frame after reload')
  console.log('Highlights: playback, selection, zoom, split, slider updates, orientation and persistence OK')
  const open = async (id: string) => {
    await saved()
    await q('nav [href="#home"]').click()
    await q('.mod-card[href="#' + id + '"]').click()
  }
  const crop = (selector: string, x: number, y: number) => q(selector).evaluate((c: HTMLCanvasElement, p) =>
    Array.from(c.getContext('2d')!.getImageData(p.x + 1, p.y + 1, 32, 32).data), { x, y })
  await open('theme')
  const themeReady = () => q('.theme-stage[data-ready=true]').waitFor()
  await themeReady()
  await enabled.check()
  await q('.theme-card:has([data-preset=moon])').click()
  await themeReady()
  await q('[data-scene=shortcuts]').click()
  await q('[data-side=result]').click()
  await themeReady()
  const theme = '[data-stage=image]'
  const { w, h } = await q(theme).evaluate((c: HTMLCanvasElement) => ({ w: c.width, h: c.height }))
  const bar = shortcutLayout(false, 5)
  const [ox, oy] = origin('shortcuts', false, w, h)
  const [ax, ay] = bar.anchor(w, h)
  const [tx, ty] = bar.slot(0, 0)
  const themed = await crop(theme, ox + ax + tx, oy + ay + ty)
  await q('[data-side=stock]').click()
  await themeReady()
  assert.notDeepEqual(await crop(theme, ox + ax + tx, oy + ay + ty), themed)
  await open('highlights')
  await ready()
  await seek(0)
  const panelSlot = async (row: number, i: number) => {
    const [x,y] = shortcutLayout(false, 2).slot(row,i)
    return crop('[data-hl-panel]', x + 16, y + 53)
  }
  assert(await panelSlot(0,0).then(r => r.every((v,i) => v === themed[i])), 'F1 differs between the two editors')
  const idle = await panelSlot(1,0)
  await q('[data-hl-slot=row1-0]').click()
  await ready()
  assert.notDeepEqual(await panelSlot(1,0), idle, 'Second row should play cooldown')
  assert.deepEqual(await panelSlot(0,0), themed, 'Cooling another slot must not change F1')
  await q('[data-hl-home]').click()
  await ready()
  assert.deepEqual(await panelSlot(1,0), idle)
  console.log('Highlights: identical themed F1 pixels, independent upper-row cooldown and reset OK')
  for (const lang of ['en', 'ru']) {
    await q('#site-language').click()
    await q('#site-language-menu [data-value=' + lang + ']').click()
    await q('html[lang=' + lang + '] #highlights-editor[data-ready=true]').waitFor()
    assert.equal(await q('[data-hl-track]').count(), 3)
    assert.equal(await q('[data-hl-track=gold], [data-hl-enable=gold]').count(), 0)
    assert.doesNotMatch(await q('#highlights-editor').innerText(), /серебр|золот|условная|silver|gold|illustrative/i)
    for (const width of [320,390,768,1024,1100,1280,1366,1920]) {
      await page.setViewportSize({width, height:width === 1280 ? 720 : 900})
      for (const vertical of [false,true]) {
        await q('[data-hl-vertical]').setChecked(vertical)
        await ready()
        const bad = await page.evaluate(async () => {
          await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))
          const clipped = [...document.querySelectorAll<HTMLElement>('#shell, #body, main, #highlights-editor, .hl-head, .hl-board, .hl-preset, .hl-parameters, .hl-below')]
            .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.id || el.className)
          const art = document.querySelector('[data-hl-panel]')!.getBoundingClientRect()
          const scene = document.querySelector('.hl-scene')!.getBoundingClientRect()
          if (art.left < scene.left - 1 || art.right > scene.right + 1) clipped.push('panel')
          return clipped
        })
        assert.deepEqual(bad, [], 'Clipped ' + lang + ' ' + width + ' vertical=' + vertical)
      }
    }
  }
  assert.deepEqual(errors, [])
  console.log('Highlights: 32 RU/EN layouts OK')
} finally { await browser.close() }
