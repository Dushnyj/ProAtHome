import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { fixture } from './studio-fixture.ts'

// Local test only: the browser's disposable OPFS holds the two files and
// all backups. Simulate loss of permission on the remembered root handle,
// never a real picker or permission grant on the user's computer.
const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
await mkdir('test-results/studio', { recursive: true })
const browser = await chromium.launch({ channel, headless: true })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
  const url = 'https://reconnect.pah.test/'
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(45000)
  await page.route(url, route => route.fulfill({ path: resolve('dist/ProAtHome.html'), contentType: 'text/html; charset=utf-8' }))
  await page.addInitScript(() => {
    const root = FileSystemDirectoryHandle.prototype
    const fileHandle = root.getFileHandle
    root.getFileHandle = async function (name, options) {
      if (this.name === 'SysTextures' && ['ui.ugx', 'L2UI_SCRYDE.utx', 'ScrydeUI_S.utx'].includes(name))
        sessionStorage.serverReads = Number(sessionStorage.serverReads || 0) + 1
      if (sessionStorage.failBackup && this.name === 'targets' && options?.create && name.endsWith('.bin'))
        throw new DOMException('Test: backup space exhausted', 'QuotaExceededError')
      return fileHandle.call(this, name, options)
    }
    Object.defineProperty(root, 'queryPermission', { value: async function(this: FileSystemDirectoryHandle) {
      if (this.name !== 'Scryde-test') return 'granted'
      sessionStorage.queries = Number(sessionStorage.queries || 0) + 1
      return sessionStorage.permission ?? 'granted'
    } })
    Object.defineProperty(root, 'requestPermission', { value: async function(this: FileSystemDirectoryHandle) {
      if (this.name !== 'Scryde-test') throw Error('A package requested independent access')
      sessionStorage.prompts = Number(sessionStorage.prompts || 0) + 1
      sessionStorage.permission = sessionStorage.decision ?? 'denied'
      return sessionStorage.permission
    } })
  })
  await page.goto(url)
  const q = (selector: string) => page.locator(selector)
  const idle = () => q('#busy').waitFor({ state: 'hidden' })
  const prompts = () => page.evaluate(() => Number(sessionStorage.prompts || 0))
  const files = await fixture(page)
  const skill = 'L2_SkillTime.utx', ui = 'L2UI.utx'
  async function originals() {
    await files.install(resolve('fixtures/local/Scryde/SysTextures', skill))
    await files.install(resolve('fixtures/local/Scryde-stock/SysTextures', ui))
  }
  const hashes = () => Promise.all([files.hash(skill), files.hash(ui)])
  await originals()
  const stock = await hashes()
  await q('header [data-action=folder]').click()
  await idle()
  for (const [mod, select] of [
    ['cooldown', 'label:has([data-field=style][value=outline])'],
    ['targets', '[data-state=target] [data-emblem=chevrons]'],
  ] as const) {
    await q('.mod-card[href="#' + mod + '"]').click()
    await q('#enabled').check()
    await q(select).click()
    await q('#saved[data-saved=true]').waitFor({ state: 'attached' })
    await q('nav [href="#home"]').click()
  }
  async function confirmBatch(selector: string, cancel = false) {
    await q(selector).click()
    await q('dialog[open]').waitFor()
    const list = await q('dialog[open] .target').allTextContents()
    assert.equal(list.length, 2)
    for (const name of [skill, ui]) assert(list.some(row => row.includes(name)))
    await q('dialog [value=' + (cancel ? 'cancel' : 'ok') + ']').click()
    // <dialog> queues 'close' before the client starts its async preflight.
    // Waiting only for a hidden busy indicator can return before the write.
    if (!cancel) await q(selector === '[data-action=restore-all]' ?
      'body[data-client=original]' : 'body[data-client=applied]').waitFor()
    await idle()
  }
  // Failure while staging the second backup must not leave the first
  // package applied. A retry should reuse the verified first backup.
  await page.evaluate(() => { sessionStorage.failBackup = '1' })
  await q('#apply').click()
  await q('dialog[open] [value=ok]').click()
  await q('#notice.error').waitFor()
  await idle()
  assert.deepEqual(await hashes(), stock)
  await page.evaluate(() => { delete sessionStorage.failBackup })
  await confirmBatch('#apply')
  await q('nav [href="#settings"]').click()
  await q('.connection .connection-row').first().waitFor()
  assert.equal(await q('[data-action=download], .package-file, footer #status').count(), 0)
  assert.doesNotMatch(await q('footer').innerText(), /\.utx/i)
  assert.doesNotMatch(await q('main').innerText(), /\.utx|Скачать копию|SHA-256/)
  await q('main').screenshot({ path: 'test-results/studio/connection.png' })
  const modified = await hashes()
  for (const i of [0, 1]) assert.notEqual(modified[i], stock[i])
  await page.evaluate(() => { sessionStorage.permission = 'prompt' })
  await page.reload()
  const reconnect = '#warning [data-folder-access] [data-action=refresh]'
  await q(reconnect).waitFor()
  assert.equal(await q('#warning button').count(), 1)
  await q('#content').screenshot({ path: 'test-results/studio/access.png' })
  assert.equal(await q('#warning [data-package]').count(), 0)
  assert(await q('#apply').isDisabled())
  const previous = await page.evaluate(() => {
    const n = Number(sessionStorage.queries)
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    return n
  })
  await page.waitForFunction(n => Number(sessionStorage.queries) > n, previous)
  assert.equal(await prompts(), 0, 'Passive rechecks cannot open a permission prompt')
  await q(reconnect).click()
  await idle()
  assert.equal(await prompts(), 1)
  assert(await q(reconnect).isVisible())
  assert.deepEqual(await hashes(), modified)
  await page.evaluate(() => { sessionStorage.decision = 'granted' })
  await q(reconnect).click()
  await q('#warning').waitFor({ state: 'hidden' })
  await idle()
  assert.equal(await prompts(), 2)
  assert.deepEqual(await hashes(), modified)
  assert(await q('#apply').isDisabled())

  await originals()
  await q('header [data-action=refresh]').click()
  await idle()
  const repeat = '#warning [data-action=repeat]'
  await q(repeat).waitFor()
  assert.equal(await q(repeat).count(), 1, 'A shared reset uses one prompt')
  await confirmBatch(repeat, true)
  assert.deepEqual(await hashes(), stock)
  await confirmBatch(repeat)
  assert.deepEqual(await hashes(), modified)
  assert.equal(await page.evaluate(() => Number(sessionStorage.serverReads || 0)), 0,
    'Unrelated mods must not read the extra 254 MB of unused theme packages')
  await q('nav [href="#restore"]').click()
  await q('[data-action=restore-all]').waitFor()
  assert.equal(await q('.recovery-file').count(), 2)
  assert.equal(await q('[data-action=recover-set]').count(), 1, 'Same set across files appears once')
  assert.doesNotMatch(await q('#recovery').innerText(), /SHA-256|[0-9a-f]{12}/)
  await q('main').screenshot({ path: 'test-results/studio/recovery.png' })
  for (const width of [320, 420, 720, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    assert.deepEqual(await q('#body, #recovery, .recovery-file, .saved-version').evaluateAll(nodes =>
      nodes.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.className)), [])
  }
  await confirmBatch('[data-action=restore-all]', true)
  assert.deepEqual(await hashes(), modified)
  await confirmBatch('[data-action=restore-all]')
  assert.deepEqual(await hashes(), stock)
  assert.equal(await prompts(), 2)
  assert.deepEqual(errors, [])
  console.log('Folder-level reconnect, denial, grant, grouped launcher reset and full restore OK')
} finally {
  await browser.close()
}
