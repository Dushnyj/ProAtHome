import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { openUtx } from 'utx-engine'
import { folder, samples } from '../../tools/local.ts'
import { fixture } from '../fixture.ts'

const local = process.argv.includes('--local')
const files = local ? samples() : []
const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
const browser = await chromium.launch({ channel, headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 }, offline: true })
  page.setDefaultTimeout(12000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', request => { if (/^https?:/i.test(request.url())) errors.push(request.url()) })
  page.on('console', item => { if (item.type() === 'error') errors.push(item.text()) })
  const loc = (s: string) => page.locator(s)
  const count = async (n: number) => {
    await page.waitForFunction(expected => {
      const current = document.querySelector('#count')!.textContent!.split('/')[0]!.replace(/\s/g, '')
      return current === String(expected)
    }, n)
  }
  const numbers = async (s: string) => (await loc(s).textContent())!.replace(/\s/g,'').match(/\d+/g)?.map(Number)
  const ready = async () => {
    await loc('#workspace:is([data-state="ready"], [data-state="error"])').waitFor({ timeout: 240000 })
    assert.equal(await loc('#workspace').getAttribute('data-state'), 'ready', await loc('#notice').innerText())
  }
  const shot = async (name: string) => page.screenshot({ path: 'test-results/catalog/' + name + '.png' })
  const preview = loc('#preview canvas')
  const rows = loc('#list .row')
  const search = loc('#search')
  const detail = loc('#details')
  await mkdir('test-results/catalog', { recursive: true })
  await page.goto(pathToFileURL(resolve('dist/ProAtHome-Catalog.html')).href)
  try {
    if (local) {
      // samples() verifies the complete folder inventory and forbids symlinks before access.
      const start = Date.now()
      await loc('#folder').setInputFiles(folder)
      await ready()
      console.log('Offline browser indexing:', (Date.now() - start) / 1000, 's', await loc('#totals').textContent(),
        await loc('#summary').textContent())
      assert.deepEqual(await numbers('[data-tab=files] span'), [files.length])
      assert.deepEqual(await numbers('[data-tab=textures] span'), [67920])
      assert.deepEqual(await numbers('[data-tab=links] span'), [105050])
      assert.deepEqual(await numbers('[data-tab=rows] span'), [509012])
      assert.deepEqual(await numbers('#summary'), [102283, 105050])
      await search.fill('id:1086 level:1')
      await count(1)
      await rows.first().click()
      await detail.getByText('skill_i.skill1086', { exact: true }).waitFor()
      await preview.waitFor()
      const pixels = await preview.evaluate((c: HTMLCanvasElement) =>
        Array.from(c.getContext('2d')!.getImageData(0,0,c.width,c.height).data))
      const icon = openUtx('Icon.utx', await readFile(resolve(folder, 'SysTextures/Icon.utx')))
      const expected = icon.pixels('skill_i.skill1086').rgba
      assert.equal(pixels.length, expected.length)
      assert(expected.every((c,i) => c === pixels[i] || (i % 4 !== 3 && !expected[i - i % 4 + 3])))
      await shot('skill')
      await detail.getByRole('button', { name: 'Исходная запись DAT' }).click()
      await loc('#show-fields').click()
      await detail.getByText('is_debuff', { exact: true }).waitFor()
      assert.equal(await loc('.candidate').count(), 2)
      await detail.getByRole('button', { name: /Ссылки из записи/ }).click()
      await loc('#restriction').waitFor()
      await count(1)
      await detail.getByText('skill_i.skill1086', { exact: true }).waitFor()
      await loc('.candidate').first().click()
      await detail.getByRole('button', { name: /Где используется/ }).click()
      await loc('#restriction').waitFor()
      await rows.first().waitFor()
      assert((await numbers('#count'))![0]! >= 62)
      await loc('[data-tab=links]').click()
      await search.fill('icon.skilltransform4')
      await loc('#status').selectOption('ambiguous')
      await count(4)
      await rows.first().click()
      await loc('.candidate').nth(1).waitFor()
      assert.equal(await preview.count(), 0)
      await shot('ambiguous')
      await loc('.candidate').first().click()
      await detail.getByRole('button', {name: /Возможные ссылки/}).click()
      await loc('#restriction').waitFor()
      await rows.first().waitFor()
      assert((await numbers('#count'))![0]! >= 4)
      await loc('#issues').click()
      await count(13)
      await search.fill('.dat')
      await count(8)
      await search.fill('.utx')
      await count(5)
      await rows.first().click()
      await detail.getByText(/ActiveAnticheatCrypt/).first().waitFor()
      await loc('[data-tab=rows]').click()
      await count(509012)
      await loc('#list').press('End')
      await loc('.row[aria-posinset="509012"][aria-selected="true"]').waitFor()
      assert(await rows.count() <= 128)
      await search.fill('skillgrp id:1086 level:1')
      await count(1)
      await loc('#show-fields').waitFor()
      await shot('rows')
      await loc('[data-tab=textures]').click()
      await search.fill('Height.22_11_S')
      await rows.filter({ hasText: 'Height.22_11_S' }).first().click()
      await detail.getByText(/T_21_24\.utx/).first().waitFor()
      await preview.waitFor()
      await loc('#folder').setInputFiles(folder)
      await loc('#cancel').click()
      await loc('#workspace[data-state=empty]').waitFor()
      console.log('Pixel comparison, reverse and candidate links, 13 unsupported files, external palette, cancellation OK')
    }
    const { filename, bytes } = fixture()
    await loc('#files').setInputFiles([
      { name: filename, buffer: bytes, mimeType: 'application/octet-stream' },
      { name: 'Bad.dat', buffer: Buffer.from('ActiveAnticheatCrypt'), mimeType: 'application/octet-stream' },
    ])
    await ready()
    await count(2)
    await rows.first().click()
    await preview.waitFor()
    assert.equal(await preview.getAttribute('width'), '8')
    await search.fill('unknowntexture')
    await loc('#no-results').waitFor()
    await search.fill('')
    await count(2)
    await page.setViewportSize({ width: 390, height: 844 })
    await rows.nth(1).click()
    await detail.waitFor()
    await shot('narrow')
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await loc('#to-list').click()
    await rows.first().waitFor()
    assert.deepEqual(errors, [])
    console.log('Synthetic UTX, unsupported DAT, empty search, mobile navigation, no network requests OK')
  } catch (e) {
    console.error((await loc('#workspace').innerText()).slice(0,800), errors)
    await shot('failure')
    throw e
  }
} finally { await browser.close() }
