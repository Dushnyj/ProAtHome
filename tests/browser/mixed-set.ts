import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { datFile, labels, packageFile } from '../../src/skill-icons/names.ts'
import { fixture } from './studio-fixture.ts'

// Use the real studio, workers and permissions flow against an isolated OPFS.
// One set owns unrelated UTX files as well as a linked DAT + generated UTX.
const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
const browser = await chromium.launch({ channel, headless: true })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(90000)
  const url = 'https://mixed.pah.test/'
  await page.route(url, route => route.fulfill({ path: resolve('dist/ProAtHome.html'), contentType: 'text/html; charset=utf-8' }))
  await page.goto(url + '#skillIcons')
  const files = await fixture(page)
  const patch = 'patch.utx', skill = 'L2_SkillTime.utx'
  for (const name of [datFile,...labels]) await files.install(resolve('fixtures/local/Scryde/Scryde',name),'Scryde')
  await files.install(resolve('fixtures/local/Scryde/SysTextures', skill))
  await files.install(resolve('fixtures/local/Scryde-stock/SysTextures', patch))
  const hashes = () => Promise.all([files.hash(patch), files.hash(skill), files.hash(datFile,'Scryde')])
  const stock = await hashes()
  const tables = () => Promise.all(labels.map(name => files.hash(name,'Scryde')))
  const text = await tables()
  const q = (selector: string) => page.locator(selector)
  const enabled = q('#enabled')
  const saved = () => q('#saved[data-saved=true]').waitFor()
  const open = async (id: string) => {
    await q('nav [href="#home"]').click()
    await q('.mod-card[href="#' + id + '"]').click()
    await enabled.waitFor()
  }
  async function confirm(button: string, names: string[], cancel = false) {
    await q(button).click()
    const dialog = q('dialog[open]')
    await dialog.waitFor()
    const targets = await dialog.locator('.target').allTextContents()
    assert.equal(targets.length, names.length, targets.join(', '))
    for (const name of names) assert(targets.some(t => t.includes(name)), name)
    await dialog.locator(cancel ? '[value=cancel]' : '[value=ok]').click()
    await dialog.waitFor({ state: 'hidden' })
    if (cancel) return
    await q('#notice:not([hidden])').waitFor()
    await q('#busy').waitFor({ state: 'hidden' })
    assert.equal(await q('#notice.error').count(), 0, await q('#notice').textContent() ?? '')
    await q('[data-action=dismiss]').click()
  }

  await q('[data-find=skill]').fill('#1086')
  await q('[data-entry=s1086]').click()
  await q('[data-do=edit]').click()
  await q('dialog[open] [data-frame=line]').click()
  await q('dialog[open] [data-done]').click()
  if (await q('[data-consent]').count()) await q('[data-consent]').check()
  await saved()
  assert(!await enabled.isChecked())
  await enabled.check()
  await open('triggers')
  await q('[data-find=trigger]').fill('#1086')
  await q('[data-tr-id="1086"]').click()
  await saved()
  assert(await enabled.isChecked())
  await open('cooldown')
  await q('label:has([data-field=style][value=outline])').click()
  assert(!await enabled.isChecked())
  await enabled.check()
  await open('macros')
  await q('[data-family="Vesper"] [data-armor-start]').click()
  await saved()
  await page.reload()
  await q('.mc-saved').first().waitFor()
  assert.equal(await q('.mc-saved').count(), 3)
  assert(!await enabled.isChecked())
  await q('header [data-action=folder]').click()
  await q('[data-macro-views] [data-view=live]').waitFor()
  await confirm('#apply', [skill,datFile,packageFile], true)
  assert.deepEqual(await hashes(), stock)
  await enabled.check()
  const all = [patch,skill,datFile,packageFile]
  await confirm('#apply', all)
  const installed = await hashes()
  for (const [i,hash] of installed.entries()) assert.notEqual(hash, stock[i])
  const pack = await files.hash(packageFile)
  assert.ok(await q('#apply').isDisabled())
  await enabled.uncheck()
  await confirm('#apply', [patch])
  assert.deepEqual(await hashes(), [stock[0],installed[1],installed[2]])
  assert.equal(await files.hash(packageFile), pack)
  await q('nav [href="#restore"]').click()
  await confirm('[data-action=restore-all]', [skill,datFile,packageFile])
  assert.deepEqual(await hashes(), stock)
  assert.deepEqual(await tables(), text)
  const exists = await page.evaluate(async name => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Scryde-test')
    const folder = await root.getDirectoryHandle('SysTextures')
    try { await folder.getFileHandle(name); return true }
    catch (e) { if (e instanceof DOMException && e.name === 'NotFoundError') return false; throw e }
  }, packageFile)
  assert(!exists)
  assert.deepEqual(errors, [])
  console.log('Mixed set: single confirmation, triggers + icons in one DAT, new UTX + two UTX, selective rollback and full restoration OK')
} finally { await browser.close() }
