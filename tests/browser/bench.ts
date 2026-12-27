import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { openUtx } from 'utx-engine'
import { frame } from 'utx-engine/frame'
import { fixture } from '../fixture.ts'

const local = process.argv.includes('--local')
const { filename, bytes } = local
  ? { filename: 'Icon.utx', bytes: await readFile('fixtures/local/Icon.utx') }
  : fixture()
const path = local ? 'skill_i.skill1086' : 'Group.Tile'
const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
const html = pathToFileURL(join(process.cwd(), 'dist', 'ProAtHome-UTX.html')).href
const browser = await chromium.launch({ channel, headless: true })
try {
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1240, height: 840 } })
  page.setDefaultTimeout(7500)
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('request', request => {
    if (/^https?:/.test(request.url())) errors.push('Unexpected request: ' + request.url())
  })
  await page.context().setOffline(true)
  await page.goto(html)
  const input = page.locator('#file')
  await input.setInputFiles({ name: filename, mimeType: 'application/octet-stream', buffer: bytes.subarray(0, 100) })
  await page.locator('#error:visible').waitFor()
  assert.equal(await page.locator('#export').isVisible(), false)
  await input.setInputFiles({ name: filename, mimeType: 'application/octet-stream', buffer: bytes })
  await page.locator('#export:enabled').waitFor()
  assert.equal(await page.locator('#selected').textContent(), path)
  await page.locator('#search').fill('missing-object-123456')
  assert.equal(await page.locator('#list button').count(), 0)
  await page.locator('#search').fill(local ? '1086' : 'tile')
  await page.getByRole('button', { name: path, exact: true }).click()
  await page.locator('#export:enabled').waitFor()

  const pkg = openUtx(filename, bytes)
  const original = pkg.pixels(path)
  const edit = { path, image: frame(original, [48, 255, 104], 2) }
  const preview = pkg.preview(edit)
  const canvas = (id: string) => page.locator(id).evaluate((c: HTMLCanvasElement) =>
    Array.from(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data))
  assert.deepEqual(await canvas('#before'), [...original.rgba])
  assert.deepEqual(await canvas('#after'), [...preview.rgba])
  const folder = local ? 'test-results/icon' : 'test-results/synthetic'
  await mkdir(folder, { recursive: true })
  await page.screenshot({ path: folder + '/bench.png', fullPage: true })
  await page.locator('#pair').screenshot({ path: folder + '/comparison.png' })
  const downloadPromise = page.waitForEvent('download')
  await page.locator('#export').click()
  const download = await downloadPromise
  assert.equal(download.suggestedFilename(), filename)
  const out = await mkdtemp(folder + '/run-')
  await download.saveAs(join(out, filename))
  const result = await readFile(join(out, filename))
  const expected = pkg.build([edit])
  assert.deepEqual(result, Buffer.from(expected.bytes))
  assert.deepEqual(openUtx(filename, result).pixels(path), preview)
  await page.setViewportSize({ width: 375, height: 740 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  await page.locator('#thickness').focus()
  await page.keyboard.press('ArrowRight')
  await page.locator('#export:enabled').waitFor()
  assert.notDeepEqual(await canvas('#after'), [...preview.rgba])
  await input.setInputFiles({ name: 'wrong.utx', mimeType: 'application/octet-stream', buffer: bytes })
  await page.locator('#error:visible').waitFor()
  assert.equal(await page.locator('#export').isVisible(), false)
  assert.deepEqual(errors, [])
  console.log(`Offline browser OK: ${channel}, ${path}, ${expected.changedBytes} changed bytes, ${out}`)
} finally {
  await browser.close()
}
