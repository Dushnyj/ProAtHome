import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createWorkspace } from 'datelier/sdk'
import { datFile, labels, packageFile } from '../../src/skill-icons/names.ts'
import { skillInputs } from '../../tools/skill-inputs.ts'
import { fixture } from './studio-fixture.ts'

// Only the folder picker is replaced. DAT, journal, worker, permissions and
// restoration all use real handles in this Chromium profile's private storage.
const input = skillInputs()
const tables = await input.load([datFile,...labels],'Scryde')
const art = ['Icon.utx','ScrydeIcon.utx']
await input.load(art,'SysTextures')
const channel = process.env.PAH_BROWSER ?? (process.platform==='win32'?'msedge':'chromium')
const browser = await chromium.launch({channel,headless:true})
try {
  const page = await browser.newPage({offline:true,viewport:{width:1366,height:768}})
  page.setDefaultTimeout(90000)
  const errors:string[] = []
  page.on('pageerror',e=>errors.push(e.message))
  const url = 'https://triggers.pah.test/'
  await page.route(url,r=>r.fulfill({path:resolve('dist/ProAtHome.html'),contentType:'text/html; charset=utf-8'}))
  await page.goto(url+'#triggers')
  const files = await fixture(page,{monitorIcons:false}) // include Icon.utx; check both texture hashes after restoration
  for (const name of [datFile,...labels]) await files.install(resolve('fixtures/local/Scryde/Scryde',name),'Scryde')
  for (const name of art) await files.install(resolve('fixtures/local/Scryde/SysTextures',name))
  const hash = () => files.hash(datFile,'Scryde')
  const protectedHashes = () => Promise.all([...labels.map(n=>files.hash(n,'Scryde')),...art.map(n=>files.hash(n))])
  const original = await hash(), protectedFiles = await protectedHashes()
  const q = (selector:string) => page.locator(selector)
  const live = async () => {
    await q('.tr-hud canvas[data-ready=true]').waitFor()
    await q('[data-hud=before]').click()
    await q('.tr-hud canvas[data-side=live]').waitFor()
  }
  const apply = async (cancel = false) => {
    await q('#apply').click()
    const dialog = q('dialog[open]')
    await dialog.waitFor()
    const targets = await dialog.locator('.target').allTextContents()
    assert.equal(targets.length,1,targets.join(', '))
    assert(targets[0]!.includes(datFile) && !targets[0]!.includes(packageFile))
    await dialog.locator(cancel?'[value=cancel]':'[value=ok]').click()
    await dialog.waitFor({state:'hidden'})
    if (cancel) return
    await q('#notice:not([hidden])').waitFor()
    await q('#busy').waitFor({state:'hidden'})
    assert.equal(await q('#notice.error').count(),0,await q('#notice').textContent() ?? '')
    await q('[data-action=dismiss]').click()
  }
  async function noPackage() {
    const found = await page.evaluate(async name => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Scryde-test')
      const dir = await root.getDirectoryHandle('SysTextures')
      try { await dir.getFileHandle(name); return true }
      catch (e) { if (e instanceof DOMException && e.name==='NotFoundError') return false; throw e }
    },packageFile)
    assert(!found)
  }
  await q('header [data-action=folder]').click()
  await q('#busy').waitFor({state:'hidden'})
  await live()
  await q('[data-find=trigger]').fill('#1086')
  await q('[data-tr-id="1086"] img[src]').waitFor()
  await q('[data-tr-id="1086"]').click()
  await q('[data-tr-range]').selectOption('ordinary')
  await q('#saved[data-saved=true]').waitFor()
  await apply(true)
  assert.equal(await hash(),original)
  await apply()
  const installed = await hash()
  assert.notEqual(installed,original)
  await noPackage()
  const bytes = await page.evaluate(async name=>{
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Scryde-test')
    const file = await (await (await root.getDirectoryHandle('Scryde')).getFileHandle(name)).getFile()
    const src = new Uint8Array(await file.arrayBuffer())
    let text=''
    for (let i=0;i<src.length;i+=16384) text+=String.fromCharCode(...src.subarray(i,i+16384))
    return btoa(text)
  },datFile)
  const sdk = createWorkspace([{path:datFile,bytes:tables.get(datFile)!},{path:'out/'+datFile,bytes:Buffer.from(bytes,'base64')}])
  const diff = await sdk.compare(datFile,'out/'+datFile)
  assert.deepEqual(diff.map(c=>[c.before!.skill_id,c.before!.skill_level,c.fields,c.before!.is_magic,c.after!.is_magic]),
    [[1086,1,['is_magic'],1,4],[1086,2,['is_magic'],1,4]])
  await page.reload()
  await live()
  assert(await q('#enabled').isChecked())
  await q('[data-tr-pick="1086"]').click()
  await q('[data-tr-rank]').selectOption('1')
  await live()
  await q('.tr-hud canvas[data-side=live][data-triggers*="1086"]').waitFor()
  await q('[data-tr-rank]').selectOption('101')
  await live()
  await q('.tr-hud canvas[data-side=live]:not([data-triggers*="1086"])').waitFor()
  // Simulate the launcher restoring its own baseline without touching the
  // studio journal. A manual refresh must invalidate both the HUD and deploy cache.
  await files.install(resolve('fixtures/local/Scryde/Scryde',datFile),'Scryde')
  assert.equal(await hash(),original)
  await q('header [data-action=refresh]').click()
  await q('#busy').waitFor({state:'hidden'})
  await live()
  await q('[data-tr-rank]').selectOption('1')
  await live()
  await q('.tr-hud canvas[data-side=live]:not([data-triggers*="1086"])').waitFor()
  await apply()
  assert.equal(await hash(),installed)
  await q('.tr-hud canvas[data-ready=true]').waitFor()
  await q('#enabled').uncheck()
  await apply()
  assert.equal(await hash(),original)
  await noPackage()
  assert.deepEqual(await protectedHashes(),protectedFiles)
  assert.deepEqual(errors,[])
  await input.verify()
  console.log('OPFS Scryde: Haste 1/2 only, exact diff, live enchant preview, launcher reset and reapply, no UTX writes, byte-exact restore OK')
} finally { await browser.close() }
