import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium, type Page } from 'playwright'
import { createWorkspace } from 'datelier/sdk'
import { gameFiles } from '../../src/game-language.ts'
import { presetNames } from '../../src/system-messages/profiles.ts'
import { servePages } from '../../tools/serve-pages.ts'
import { positions } from '../../src/studio/message-preview.ts'

const browser = await chromium.launch({channel:process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')})
const server = process.env.PAH_TEST_PAGES === '1' ? await servePages() : undefined
const ru = gameFiles.ru.systemMessages, en = gameFiles.en.systemMessages
const withCopies = process.env.TEST_SYSTEMMSG === '1'

// Real, transferable directory handles. Only the picker is stubbed. All writes
// go to the test context's private origin storage, never the source fixtures.
async function install(page:Page) {
  const fixtures = new Map<string,Buffer>()
  for (const file of [ru,en]) {
    const bytes = await readFile(new URL('../../local/system-messages/Scryde/'+file,import.meta.url))
    fixtures.set(file,bytes)
    await page.evaluate(async ({file,base64})=>{
      const root = await navigator.storage.getDirectory()
      const folder = await root.getDirectoryHandle('Scryde',{create:true})
      const writer = await (await folder.getFileHandle(file,{create:true})).createWritable()
      await writer.write(Uint8Array.from(atob(base64),c=>c.charCodeAt(0)))
      await writer.close()
    },{file,base64:bytes.toString('base64')})
  }
  return fixtures
}

async function bytes(page:Page, file:string) {
  const b64 = await page.evaluate(async file=>{
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('Scryde')
    const entry = await (await folder.getFileHandle(file)).getFile()
    const bytes = new Uint8Array(await entry.arrayBuffer())
    let data = ''
    for (let i=0;i<bytes.length;i+=4096) data += String.fromCharCode(...bytes.slice(i,i+4096))
    return btoa(data)
  },file)
  return Buffer.from(b64,'base64')
}

try {
  const page = await browser.newPage({offline:!server,viewport:{width:1366,height:768}})
  page.setDefaultTimeout(15000)
  const errors:string[] = []
  page.on('pageerror', e => errors.push(e.message))
  const q = (selector:string) => page.locator(selector)
  const ready = () => q('#busy').waitFor({state:'hidden',timeout:45000})
  const lang = async (menu:'site'|'game',value:string) => {
    await q('#'+menu+'-language').click()
    await q('#'+menu+'-language-menu [data-value='+value+']').click()
    await ready()
  }
  const action = async (button:string, answer='ok') => {
    await q(button).click()
    await q('dialog[open] [value='+answer+']').click()
    // The dialog close event runs after the click. A hidden busy indicator
    // by itself cannot distinguish "not started" from "finished".
    if (answer==='ok' && (button==='#apply' || button==='[data-action=restore-messages]')) {
      await q('#busy:visible, #notice.error:visible').first().waitFor()
    }
    await ready()
    const error = await q('#notice.error:visible').textContent({timeout:300}).catch(()=>null)
    assert.equal(error,null)
  }
  await mkdir('test-results/system-messages',{recursive:true})
  const shot = (name:string) => page.screenshot({path:'test-results/system-messages/'+name+'.png'})
  // An intercepted origin provides OPFS in the standalone run.
  if (!server) await page.route('https://studio.test/',route=>route.fulfill({path:'dist/ProAtHome.html',contentType:'text/html'}))
  await page.addInitScript(()=>Object.defineProperty(window,'showDirectoryPicker',{value:()=>navigator.storage.getDirectory()}))
  await page.goto(server?.url ?? 'https://studio.test/')
  await q('a[href="#systemMessages"]').click()
  await q('#msg-text').waitFor()
  assert(!await q('#enabled').isChecked())
  assert.equal(await q('[data-message]').count(),127)
  const preset = (name:string) => q('[data-msg-preset='+name+']')
  const switchTo = async (name:typeof presetNames[number]) => {
    await preset(name).click()
    assert(!await q('dialog[open]').count(), 'Switching presets must not discard edits or require a reset')
    assert.equal(await preset(name).getAttribute('aria-pressed'),'true')
    assert.equal(await q('.msg-target code').first().textContent(),'#27')
  }
  const resources = q('[data-msg-group=resources]')
  const checkHunt = async (text:string) => {
    assert.equal(await q('#msg-text').inputValue(),text)
    assert.equal((await q('#msg-hex').inputValue()).toUpperCase(),'#1256AB')
    assert(!await q('#msg-screen').isChecked())
    assert.equal(await resources.getAttribute('data-custom'),'true')
    assert.equal(await q('[data-message="23"] i').count(),1)
    assert.equal(await q('[data-message="23"] span').evaluate(el=>el.style.getPropertyValue('--msg-color')),'#315ACE')
  }
  const checkCombat = async (text:string,hud:string) => {
    assert.equal(await q('#msg-text').inputValue(),text)
    assert.equal((await q('#msg-hex').inputValue()).toUpperCase(),'#A1C2F3')
    assert.equal(await q('#msg-alert').inputValue(),hud)
    assert.equal(await q('#msg-position').inputValue(),'4')
    assert.equal(await q('#msg-duration').inputValue(),'3')
    assert.equal(await q('#msg-speed').inputValue(),'1')
    assert.equal(await resources.getAttribute('data-custom'),'true')
    assert.equal(await q('[data-message="24"] i').count(),0)
  }
  const checkStandard = async (text:string) => {
    await switchTo('standard')
    assert.equal(await q('#msg-text').inputValue(),text)
    assert(!await q('#msg-screen').isChecked())
    assert.equal(await resources.getAttribute('data-custom'),'false')
    assert.equal(await q('#msg-filter option[value=changed]').innerText().then(s=>s.split(' ').pop()),'0')
  }
  assert.deepEqual(await q('[data-msg-preset]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-msg-preset'))),[...presetNames])
  assert.equal(await preset('standard').getAttribute('aria-pressed'),'true')
  assert(await q('[data-msg-source=current]').isDisabled())
  assert.equal(await q('.msg-float').textContent(),'Sleep неудачно')
  if (await q('#msg-expand').isVisible()) {
    await q('#msg-expand').click()
    await q('.msg-preview:fullscreen').waitFor()
    await q('#msg-place').click()
    await q('.msg-map').waitFor()
    await q('#msg-place').click()
    await q('#msg-expand').click()
    await q('.msg-preview:fullscreen').waitFor({state:'detached'})
  }
  await q('#msg-text').fill('Без параметров')
  assert(await q('.msg-error').isVisible())
  await q('#msg-text').press('Escape')
  assert.match(await q('#msg-text').inputValue(),/\$s2/)
  await preset('compact').click()
  assert(!await q('.msg-float').isVisible())
  assert.match(await q('.msg-caption').innerText(),/XP.*SP/)
  await preset('hunt').click()
  assert.equal(await q('.msg-float').innerText(),'Инвентарь полон')
  await preset('combat').click()
  assert.equal(await q('.msg-float').innerText(),'Каст прерван')
  assert.equal(await q('#msg-position').inputValue(),'5')
  await shot('battle')
  await q('[data-message="1299"]').click()
  assert.equal(await q('#msg-position').inputValue(),'2')
  assert.match(await q('.msg-float').innerText(),/Astra/)
  await preset('compact').click()
  assert.equal(await q('.msg-target code').first().textContent(),'#1299')
  assert(!await q('.msg-float').isVisible())
  await preset('combat').click()
  await q('#msg-filter').selectOption('available')
  assert.equal(await q('[data-message]').count(),58)
  await q('#msg-search').fill('interrupted')
  await q('[data-message="27"]').click()
  await q('#msg-search').clear()
  assert(await q('#msg-screen').isChecked())
  for (const n of positions) {
    await q('#msg-place').click()
    if (n === 5) await shot('position')
    await q('[data-anchor="'+n+'"]').click()
    assert.equal(await q('.msg-float').getAttribute('data-position'),String(n))
    assert.equal(await q('#msg-position').inputValue(),String(n))
  }
  await q('#msg-position').selectOption('4')
  await q('#msg-hex').fill('#A1C2F3')
  await q('#msg-duration').fill('3')
  await q('#msg-speed').selectOption('1')
  await q('#msg-alert').fill('Каст сорван!')
  await q('#msg-text').fill('Заклинание прервано')
  await checkStandard('Чтение заклинания прервано.')
  await switchTo('combat')
  assert.equal(await q('#msg-alert').inputValue(),'Каст сорван!')
  await q('[data-msg-source=standard]').click()
  assert(!await q('.msg-float').isVisible())
  await q('[data-msg-source=result]').click()
  assert.equal(await q('.msg-float').textContent(),'Каст сорван!')
  await q('#msg-demo').selectOption('1')
  await q('#msg-play').click()
  assert.match(await q('.msg-caption').textContent() ?? '',/Astra/)
  await q('#msg-play').click()
  await q('#msg-demo').selectOption('0')
  await q('[data-msg-group=resources]').click()
  await q('#msg-group-screen').selectOption('off')
  await q('dialog[open] [value=ok]').click()
  await q('[data-message="24"] i').waitFor({state:'detached'})
  await q('#msg-filter').selectOption('all')
  await switchTo('hunt')
  assert.equal(await q('#msg-text').inputValue(),'Чтение заклинания прервано.')
  assert(!await q('#msg-screen').isChecked())
  assert.equal(await resources.getAttribute('data-custom'),'false')
  assert.equal(await q('[data-message="24"] i').count(),1)
  await q('#msg-text').fill('Срыв на охоте')
  await q('#msg-hex').fill('#1256AB')
  await resources.click()
  await q('#msg-group-color').evaluate((input:HTMLInputElement) => {
    input.value = '#315ace'
    input.dispatchEvent(new Event('input',{bubbles:true}))
  })
  await q('#msg-group-screen').selectOption('on')
  await q('dialog[open] [value=ok]').click()
  await q('[data-msg-group=resources][data-custom=true]').waitFor()
  await checkHunt('Срыв на охоте')
  assert.equal(await preset('hunt').getAttribute('data-edited'),'true')
  assert.equal(await preset('combat').getAttribute('data-edited'),'true')
  assert.equal(await preset('standard').getAttribute('data-edited'),'false')
  assert.equal(await preset('hunt').locator('span').innerText(),'Срыв на охоте')
  assert.equal(await preset('combat').locator('span').innerText(),'Заклинание прервано')
  await action('[data-action=reset]','cancel')
  await checkHunt('Срыв на охоте')
  await action('[data-action=reset]')
  assert.equal(await preset('hunt').getAttribute('aria-pressed'),'true')
  assert.equal(await preset('hunt').getAttribute('data-edited'),'false')
  assert.equal(await preset('combat').getAttribute('data-edited'),'true')
  assert(await q('[data-action=reset]').isDisabled())
  assert.equal(await q('#msg-text').inputValue(),'Чтение заклинания прервано.')
  await q('[data-action=undo-edit]').click()
  await checkHunt('Срыв на охоте')
  await checkStandard('Чтение заклинания прервано.')
  await q('[data-action=undo-edit]').click()
  assert.equal(await preset('hunt').getAttribute('aria-pressed'),'true')
  await checkHunt('Срыв на охоте')
  await switchTo('combat')
  await checkCombat('Заклинание прервано','Каст сорван!')
  await q('#enabled').check()
  await q('#saved[data-saved=true]').waitFor()
  await shot('combat')
  await page.reload()
  await q('#msg-text').waitFor()
  await q('[data-message="27"]').click()
  await checkCombat('Заклинание прервано','Каст сорван!')
  await switchTo('hunt')
  await checkHunt('Срыв на охоте')
  await switchTo('combat')
  assert(await q('#enabled').isChecked())
  await lang('site','en')
  assert.equal(await q('.editor-heading h1').textContent(),'System messages')
  assert.equal(await q('#msg-alert').inputValue(),'Каст сорван!')
  await lang('game','en')
  assert.equal(await q('#msg-alert').inputValue(),'Cast interrupted')
  assert.equal(await q('#msg-position').inputValue(),'4')
  await q('#msg-alert').fill('Interrupted!')
  await q('#msg-screen').uncheck()
  assert(!await q('.msg-float').isVisible())
  await q('#msg-screen').check()
  assert.equal(await q('#msg-alert').inputValue(),'Interrupted!')
  await q('#msg-text').fill('Spell interrupted')
  await switchTo('hunt')
  assert.equal(await q('#msg-text').inputValue(),'Your casting has been interrupted.')
  await q('#msg-text').fill('Interrupted while hunting')
  await checkHunt('Interrupted while hunting')
  await q('#saved[data-saved=true]').waitFor()
  await page.reload()
  await q('#msg-text').waitFor()
  assert.equal(await preset('hunt').getAttribute('aria-pressed'),'true')
  await q('[data-message="27"]').click()
  await checkHunt('Interrupted while hunting')
  await checkStandard('Your casting has been interrupted.')
  await switchTo('combat')
  await checkCombat('Spell interrupted','Interrupted!')
  await shot('english')
  if (withCopies) {
    const originals = await install(page)
    await q('header [data-action=folder]').click()
    await ready()
    const current = q('[data-msg-source=current]')
    assert(await current.isEnabled(), await q('#warning').innerText())
    await q('#msg-duration').fill('61')
    assert(await q('#apply').isDisabled())
    await q('#msg-duration').press('Escape')
    assert.equal(await q('#msg-duration').inputValue(),'3')
    for (const [file,other,language,text,hud] of [
      [en,ru,'en','Spell interrupted','Interrupted!'], [ru,en,'ru','Заклинание прервано','Каст сорван!'],
    ] as const) {
      if (language === 'ru') await lang('game','ru')
      assert.equal(await q('#msg-alert').inputValue(),hud)
      assert((await q('#apply').getAttribute('title'))?.includes(file))
      await action('#apply','cancel')
      assert((await bytes(page,file)).equals(originals.get(file)!))
      await action('#apply')
      assert((await bytes(page,other)).equals(originals.get(other)!))
      const written = await bytes(page,file)
      assert(!written.equals(originals.get(file)!))
      const table = await createWorkspace([{path:file,bytes:written}]).open(file)
      const records = table.select()
      const row = records.find(r=>r.id===27)!
      assert.deepEqual([row.message,row.subMessage,row.position,row.duration,row.speed,row.colorR,row.colorG,row.colorB],
        [text,hud,4,3,1,161,194,243])
      assert.equal(records.find(r=>r.id===24)?.position,0)
      // Hunt enables every resource alert in a different color. Neither
      // those group edits nor its chat line should leak into the active DAT.
      const hp = records.find(r=>r.id===23)!
      assert.deepEqual([hp.position,hp.colorR,hp.colorG,hp.colorB],[0,255,131,123])
      await current.click()
      assert.equal(await q('.msg-float').textContent(),hud)
      assert(await q('#apply').isDisabled())
      await q('a[href="#restore"]').click()
      await action('[data-action=restore-messages]')
      assert((await bytes(page,file)).equals(originals.get(file)!))
      await q('nav a[href="#home"]').click()
      await q('a[href="#systemMessages"]').click()
      await ready()
      console.log(file,records.length,'rows; apply, reopen and restore OK')
    }
  }
  await q('#msg-reset').click()
  assert.equal(await q('#msg-position').inputValue(),'5')
  await q('[data-action=undo-edit]').click()
  assert.equal(await q('#msg-position').inputValue(),'4')
  await checkStandard(withCopies ? 'Чтение заклинания прервано.' : 'Your casting has been interrupted.')
  await q('[data-action=undo-edit]').click()
  assert.equal(await preset('combat').getAttribute('aria-pressed'),'true')
  assert.equal(await q('#msg-position').inputValue(),'4')
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  await server?.close()
}
