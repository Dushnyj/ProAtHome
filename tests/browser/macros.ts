import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, mkdtemp, readFile, rmdir, unlink } from 'node:fs/promises'
import { openUtx } from 'utx-engine'
import { decode } from 'fast-png'
import { professionIcons } from '../../src/macro-icons/render.ts'
import { chromium } from 'playwright'
import { fixture } from './studio-fixture.ts'

const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
const browser = await chromium.launch({channel,headless:true})
try {
  const page = await browser.newPage({offline:true,viewport:{width:1366,height:768}})
  const errors:string[] = []
  page.on('pageerror',err => errors.push(err.message))
  page.setDefaultTimeout(5000)
  await page.goto(pathToFileURL(resolve('dist/ProAtHome.html')).href + '#macros')
  const q = (s:string) => page.locator(s)
  const slot = (n:number) => q('[data-macro-slot="'+n+'"]')
  const image = (s:string) => q(s).evaluate((c:HTMLCanvasElement) => c.toDataURL())
  const after = () => image('canvas[data-macro-after]')
  const before = () => image('canvas[data-macro-before]')
  const read = async (n:number) => { await slot(n).click(); return after() }
  const upload = async (...colors:string[]) => {
    const files = await page.evaluate(colors => colors.map(color => {
      const c = document.createElement('canvas')
      c.width = c.height = 48
      const ctx = c.getContext('2d')!
      ctx.fillStyle = color
      ctx.fillRect(0,0,48,48)
      return c.toDataURL().split(',')[1]!
    }),colors)
    await q('[data-macro-upload]').setInputFiles(files.map((data,i) =>
      ({name:'sample'+i+'.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})))
    await q('dialog.mc-import[open] [data-import-done]').click()
  }
  await slot(1).waitFor()
  assert.equal(await q('[data-macro-slot]').count(),114)
  const undo = q('[data-action=undo-edit]')
  const enabled = q('#enabled')
  const persisted = () => q('#saved[data-saved=true]').waitFor()
  assert.equal(await enabled.isChecked(),false)
  assert.ok(await undo.isDisabled())
  assert.equal(await q('[data-macro-save],[data-macro-cancel]').count(),0)
  const original = await read(1)
  assert.equal(original,await before())
  const pack = q('[data-macro-pack]')
  async function checkScale(width:number,height:number) {
    await page.setViewportSize({width,height})
    const wrong = await page.locator('#mc canvas').evaluateAll(nodes => nodes.flatMap(node => {
      const canvas = node as HTMLCanvasElement
      const {width:w,height:h} = canvas.getBoundingClientRect()
      const scales = canvas.closest('.mc-pair') ? [2,3] : [1]
      return canvas.width === 32 && canvas.height === 32 && w === h && scales.includes(w / canvas.width) &&
        getComputedStyle(canvas).imageRendering === 'pixelated' ? [] : [canvas.parentElement?.parentElement?.className + ':' + w + '×' + h]
    }))
    assert.deepEqual([...new Set(wrong)],[], 'Non-integral macro icon scales at ' + width + '×' + height)
  }
  // Reading getImageData alone cannot detect CSS stretching or an overlay.
  // Compare the rendered screen at DPR 1 against the actual Duelist texture.
  async function checkPixels() {
    await q('[data-macro-pick="52"] canvas').scrollIntoViewIfNeeded()
    const screen = decode(await page.screenshot())
    const source = professionIcons.get('88')!
    for (const selector of ['[data-macro-slot="53"] canvas', '[data-macro-pick="52"] canvas',
      '[data-macro-after]', '.mc-strip [aria-pressed=true] canvas']) {
      const box = await q(selector).boundingBox()
      assert(box)
      const scale = box.width / 32
      let differences = 0
      for (let y = 0; y < box.height; y++) for (let x = 0; x < box.width; x++) {
        const src = 4 * (Math.floor(y / scale) * 32 + Math.floor(x / scale))
        const dst = screen.channels * ((Math.round(box.y) + y) * screen.width + Math.round(box.x) + x)
        for (let c = 0; c < 3; c++) if (source[src+c] !== screen.data[dst+c]) differences++
      }
      assert.equal(differences, 0, 'Rendered pixels: ' + selector + ' at ' + scale + '×')
    }
  }
  assert.deepEqual(await pack.locator('option').evaluateAll(options => options.map(o => (o as HTMLOptionElement).value)),
    ['armor','classes','numbers','keys','complete','stock'])
  for (const [name,count] of Object.entries({classes:38,numbers:12,keys:12,stock:114,armor:69})) {
    await pack.selectOption(name)
    await page.waitForFunction(n => document.querySelectorAll('[data-macro-pick]').length === n,count)
    if (name === 'stock') {
      assert.ok(await q('[data-macro-all]').isDisabled())
      await q('[data-macro-pick="0"]').click()
      assert.equal(await q('.mc-saved').count(),0)
      assert.ok(await undo.isDisabled())
    }
  }
  const search = q('[data-macro-search]')
  const grade = q('[data-macro-grade]')
  const vesper = q('[data-family="Vesper"]')
  const series = vesper.locator('[data-armor-start]')
  assert.equal(await q('.mc-family').count(),36)
  const badges = await q('.mc-family img.mc-grade').evaluateAll(async nodes => Promise.all(nodes.map(async n => {
    const img = n as HTMLImageElement
    await img.decode()
    return [img.alt,img.naturalWidth,img.naturalHeight,img.src]
  })))
  assert.equal(badges.length,33)
  assert.equal(new Set(badges.map(row => row[3])).size,7)
  assert(badges.every(([,w,h]) => w === 16 && h === 16))
  for (const [rank,names] of Object.entries({
    S84:['Vesper','Vorpal','Elegia'], S80:['Moirai'], S:['Dynasty','Imperial Crusader','Draconic','Major Arcana'],
  })) {
    await grade.selectOption(rank)
    assert.deepEqual(await q('.mc-family').evaluateAll(rows => rows.map(row=>row.getAttribute('data-family'))),names)
    assert.equal(await q('.mc-family img[alt="'+rank+'"]').count(),names.length)
    if (await page.evaluate(() => CSS.supports('appearance:base-select'))) {
      const selected = grade.locator('selectedcontent img')
      assert.equal(await selected.getAttribute('src'),await q('.mc-family img').first().getAttribute('src'))
    }
    await grade.selectOption('')
    await search.fill(rank.toLowerCase())
    assert.equal(await q('.mc-family').count(),names.length)
    await search.fill('')
  }
  await search.fill('веспер')
  assert.equal(await q('.mc-family').count(),1)
  assert.deepEqual(await vesper.locator('[data-macro-pick]').evaluateAll(items => items.map(b => b.getAttribute('title'))),
    ['Vesper · Тяжёлые','Vesper · Лёгкие','Vesper · Роба'])
  await slot(113).click()
  assert.ok(await series.isDisabled())
  await slot(112).click()
  await series.click()
  assert.equal(await q('.mc-saved').count(),3)
  const trio = await vesper.locator('canvas').evaluateAll(nodes => nodes.map(c => (c as HTMLCanvasElement).toDataURL()))
  assert.equal(new Set(trio).size,3)
  for (const [i,data] of trio.entries()) assert.equal(await read(112+i),data)
  await undo.click()
  assert.equal(await q('.mc-saved').count(),0)
  await grade.selectOption('B')
  assert.equal(await q('[data-macro-pick]').count(),0)
  assert.ok(await q('[data-macro-all]').isDisabled())
  await search.fill('')
  assert.equal(await q('[data-macro-pick]').count(),12)
  await grade.selectOption('')
  await search.fill('13433')
  assert.equal(await q('[data-macro-pick]').count(),1)
  await q('[data-macro-pick="0"]').click()
  assert.equal(await after(),trio[1])
  await undo.click()
  await search.fill('')
  await slot(1).click()
  await q('[data-family="Mithril Shirt"] [data-macro-pick]').click()
  assert.equal(await q('.mc-family [data-macro-pick][aria-pressed=true]').count(),2)
  await undo.click()
  const untouched = await read(70)
  await slot(1).click()
  await q('[data-macro-pick="0"]').click()
  const first = await after()
  assert.notEqual(first,original)
  assert.equal(await before(),original)
  await q('[data-macro-all]').click()
  assert.equal(await read(1),first)
  assert.notEqual(await read(69),await before())
  assert.equal(await read(70),untouched)
  await undo.click()
  assert.equal(await read(1),first)
  assert.equal(await q('.mc-saved').count(),1)
  await undo.click()
  assert.equal(await read(1),original)
  assert.equal(await read(69),await before())
  await slot(1).click()
  await upload('#ee1122','#22dd44')
  const red = await read(1)
  const green = await read(2)
  assert.notEqual(red,green)
  assert.notEqual(red,original)
  assert.notEqual(green,await before())
  await slot(114).click()
  assert.ok(await q('[data-macro-all]').isDisabled())
  await pack.selectOption('complete')
  await q('[data-macro-pick="113"]').waitFor()
  const last = await image('[data-macro-pick="113"] canvas')
  await q('[data-macro-empty]').check()
  await q('[data-macro-all]').click()
  await slot(53).click()
  for (const [width,height] of [[1920,998],[1440,900],[1140,860],[1024,768],[390,840],[320,720],[1366,768]] as const) {
    await checkScale(width,height)
    if (width === 1920 || width === 1024) await checkPixels()
  }
  console.log('Macro grid, picker, 1:1 strip and 2×/3× previews: exact rendered RGB, seven layouts OK')
  assert.equal(await read(114),last)
  assert.equal(await read(1),red)
  assert.equal(await read(2),green)
  assert.equal(await q('.mc-saved').count(),114)
  await undo.click()
  assert.equal(await q('.mc-saved').count(),2)
  assert.equal(await read(114),await before())
  await q('[data-macro-empty]').uncheck()
  await pack.selectOption('armor')
  await slot(3).click()
  await upload('#2244ee')
  const blue = await after()
  assert.notEqual(blue,await before())
  await q('[data-macro-edit]').click()
  const modal = q('dialog.si-design[open]')
  await modal.locator('[data-frame=line]').click()
  const designed = await image('dialog.si-design [data-native]')
  await modal.locator('[data-done]').click()
  const framed = await after()
  assert.equal(framed,designed)
  assert.notEqual(framed,blue)
  // A stock batch removes our overrides, not 114 explicit stock replacements.
  await pack.selectOption('stock')
  await q('[data-macro-pick="113"]').waitFor()
  await q('[data-macro-all]').click()
  assert.equal(await q('.mc-saved').count(),0)
  assert.equal(await after(),await before())
  await undo.click()
  assert.equal(await after(),framed)
  assert.equal(await q('.mc-saved').count(),3)
  await persisted()
  assert.equal(await enabled.isChecked(),false)
  // Navigation and set changes preserve saved edits but isolate each undo stack.
  const setId = await q('#active-set').inputValue()
  await q('nav a[href="#home"]').click()
  await q('.mod-card[href="#macros"]').click()
  assert.equal(await read(3),framed)
  await q('nav a[href="#sets"]').click()
  await q('[data-action=create]').click()
  await q('dialog input').fill('Macro set isolation')
  await q('dialog[open] [value=ok]').click()
  await q('#active-set option').nth(1).waitFor({state:'attached'})
  await q('nav a[href="#home"]').click()
  await q('.mod-card[href="#macros"]').click()
  await slot(3).click()
  assert.equal(await after(),await before())
  assert.ok(await undo.isDisabled())
  await q('#active-set').selectOption(setId)
  assert.equal(await read(3),framed)
  assert.equal(await q('.mc-saved').count(),3)
  assert.equal(await undo.isEnabled(),true)
  await persisted()
  await q('#site-language').click()
  await q('#site-language-menu [data-value=en]').click()
  await page.reload()
  await slot(1).waitFor()
  assert.equal(await enabled.isChecked(),false)
  assert.ok(await undo.isDisabled())
  assert.equal(await read(1),red)
  assert.equal(await read(2),green)
  assert.equal(await read(3),framed)
  await q('[data-macro-remove]').click()
  assert.equal(await after(),await before())
  await page.keyboard.press('Control+z')
  assert.equal(await read(3),framed)
  await enabled.check()
  await q('[data-action=reset]').click()
  await q('dialog[open] [value=ok]').click()
  await q('[data-action=reset]:disabled').waitFor()
  assert.ok(await enabled.isChecked())
  assert.equal(await q('.mc-saved').count(),0)
  await undo.click()
  assert.equal(await read(3),framed)
  assert.ok(await enabled.isChecked())
  if (process.argv.includes('--local')) {
    // Load only the stock fixture through the real file input. Reopen the
    // actual output of the studio worker, not a second render of the UI.
    const file = 'fixtures/local/Scryde-stock/SysTextures/patch.utx'
    const input = await readFile(file)
    await q('#open').setInputFiles(resolve(file))
    await q('[data-macro-views] [data-view=live]').waitFor({timeout:30000})
    const preview = new Map<number,number[]>()
    for (const n of [1,2,3]) {
      await slot(n).click()
      preview.set(n,await q('[data-macro-after]').evaluate((c:HTMLCanvasElement) =>
        [...c.getContext('2d')!.getImageData(0,0,32,32).data]))
    }
    const download = page.waitForEvent('download',{timeout:30000})
    await q('#apply').click()
    const saved = await download
    assert.equal(saved.suggestedFilename(),'patch.utx')
    const fileBytes = await readFile(await saved.path())
    const output = openUtx('patch.utx',fileBytes)
    const source = openUtx('patch.utx',input)
    for (let n=1;n<=114;n++) {
      const path = 'MacroWnd.MacroIcon'+n
      const actual = output.pixels(path).rgba
      if (preview.has(n)) assert.deepEqual([...actual],preview.get(n))
      else assert.deepEqual(actual,source.pixels(path).rgba)
    }
    assert.deepEqual(input,await readFile(file))
    console.log('Macro UI → worker → patch.utx: 3 exact previews, 111 untouched icons, original unchanged')

    // Re-open our three edits as someone else's baseline. A stock series
    // must now restore exactly those slots instead of skipping all or
    // creating explicit overrides for all 114.
    await q('[data-action=reset]').click()
    await q('dialog[open] [value=ok]').click()
    await q('[data-action=reset]:disabled').waitFor()
    await mkdir('test-results',{recursive:true})
    const folder = await mkdtemp(resolve('test-results','macro-baseline-'))
    const baseline = resolve(folder,'patch.utx')
    await saved.saveAs(baseline)
    try {
      await q('#open').setInputFiles(baseline)
      await page.waitForFunction(red => (document.querySelector('[data-macro-before]') as HTMLCanvasElement)
        ?.toDataURL() === red,red,{timeout:30000})
    } finally {
      await unlink(baseline)
      await rmdir(folder)
    }
    await pack.selectOption('stock')
    await q('[data-macro-all]').click()
    assert.equal(await q('.mc-saved').count(),3)
    assert.equal(await read(1),original)
    const restored = page.waitForEvent('download',{timeout:30000})
    await q('#apply').click()
    const restoredFile = await restored
    assert.ok(input.equals(await readFile(await restoredFile.path())))
    console.log('Non-stock baseline: 3 explicit resets, 111 implicit originals, byte-identical download')

    // Install in a disposable browser filesystem, never the source directory.
    page.setDefaultTimeout(30000)
    const url = 'https://macros.pah.test/'
    await page.route(url, route => route.fulfill({ path:resolve('dist/ProAtHome.html'), contentType:'text/html; charset=utf-8' }))
    await page.goto(url + '#macros')
    const files = await fixture(page)
    await files.install(resolve(file))
    const initialHash = await files.hash('patch.utx')
    await q('header [data-action=folder]').click()
    await q('body[data-client=original]').waitFor()
    await pack.selectOption('stock')
    await q('[data-macro-pick="113"]').waitFor()
    assert.ok(await q('[data-macro-all]').isDisabled())
    assert.ok(await undo.isDisabled())
    await pack.selectOption('complete')
    await q('[data-macro-pick="113"]').waitFor()
    await q('[data-macro-all]').click()
    await persisted()
    assert.equal(await enabled.isChecked(),false)
    assert.ok(await q('#apply').isDisabled())
    assert.equal(await files.hash('patch.utx'),initialHash)
    await enabled.check()
    await persisted()
    assert.equal(await q('.mc-saved').count(),114)
    const icons = () => q('[data-macro-slot] canvas').evaluateAll(nodes =>
      nodes.map(c => (c as HTMLCanvasElement).toDataURL()))
    const expected = await icons()
    async function apply() {
      await q('#apply').click()
      const targets = q('dialog[open] .target')
      await targets.first().waitFor()
      assert.equal(await targets.count(),1)
      assert.match(await targets.textContent() ?? '',/patch\.utx/)
      await q('dialog[open] [value=ok]').click()
      await q('#apply:enabled').waitFor({state:'detached'})
      await q('#busy').waitFor({state:'hidden'})
    }
    await apply()
    assert.notEqual(await files.hash('patch.utx'),initialHash)
    await page.reload()
    await q('body[data-client=applied]').waitFor()
    await q('[data-macro-views] [data-view=live]').click()
    assert.deepEqual(await icons(),expected)
    assert.equal(await q('#apply').isDisabled(),true)
    await q('#enabled').uncheck()
    await apply()
    assert.equal(await files.hash('patch.utx'),initialHash)
    assert.equal(await files.iconReads(),0)
    console.log('Full collection: 114 live icons match on reload, disabling restores identical patch.utx')
    page.setDefaultTimeout(5000)
  }
  for (const width of [1280,390,320]) {
    await page.setViewportSize({width,height:720})
    await slot(114).scrollIntoViewIfNeeded()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1 &&
      [...document.querySelectorAll('.pane')].every(e => e.scrollWidth <= e.clientWidth+1)), 'overflow '+width)
  }
  assert.deepEqual(errors,[])
  console.log('Offline macros: packs, PNG, designer, autosave, reload, scoped undo and layout OK')
} finally { await browser.close() }
