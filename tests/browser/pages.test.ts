import assert from 'node:assert/strict'
import { chromium, type Page } from 'playwright'
import { mods, type Mod } from '../../src/studio/mods.ts'
import { gamePackage } from '../fixture.ts'
import { openMarker } from '../../src/marker/index.ts'
import { filename, markerSide, paths } from '../../src/marker/profile.ts'
import { markerDefaults, markerParts } from '../../src/marker/settings.ts'
import { servePages } from '../../tools/serve-pages.ts'

// Require the output of each editor, not just its HTML shell. In particular
// the preview workers and the skill catalogue are not needed on the homepage.
const previews: Record<Mod,string> = {
  cooldown:'#controls[data-rendered=true] #preview[data-rendered=true] .zoom canvas[data-original=false]',
  targets:'#targets-editor[data-rendered=true] canvas[data-sample-kind=custom]',
  bars:'[data-bars-preview][data-ready=true] canvas[data-window=player]',
  theme:'.theme-stage[data-ready=true] canvas[data-stage=image]',
  marker:'#marker-editor[data-ready=true] canvas[data-marker-image]',
  highlights:'#highlights-editor[data-ready=true] canvas[data-hl-detail=after]',
  skillIcons:'.si-artbox[data-next] canvas',
  triggers:'.tr-hud canvas[data-ready=true]',
  macros:'#mc canvas[data-macro-after]',
  systemMessages:'.msg-stage canvas',
}

async function preview(page:Page, mod:Mod) {
  const selector = previews[mod]
  await page.locator(selector).first().waitFor()
  await page.waitForFunction(selector=>{
    const canvas = document.querySelector<HTMLCanvasElement>(selector)
    if (!canvas?.width || !canvas.height) return false
    const ctx = new OffscreenCanvas(32,32).getContext('2d')!
    ctx.drawImage(canvas,0,0,32,32)
    const pixels = new Uint32Array(ctx.getImageData(0,0,32,32).data.buffer)
    return pixels.some(pixel=>pixel !== pixels[0])
  },selector)
  assert.equal(new URL(page.url()).hash,'#'+mod)
  assert.equal(await page.locator('#enabled').isChecked(),false)
  if (mod === 'systemMessages') assert.equal(await page.locator('[data-message]').count(),127)
  if (mod === 'macros') assert.equal(await page.locator('[data-macro-slot]').count(),114)
  if (mod === 'skillIcons' || mod === 'triggers') {
    const sample = page.locator(mod === 'skillIcons' ? '.si-tile img[src]' : '[data-tr-id] img[src]').first()
    await sample.evaluate((img:HTMLImageElement)=>img.decode())
  }
}

// A real transferable handle in Chromium's private origin storage. Connecting
// a clean installation must not open the effects package or start a worker.
async function folderRoundTrip(page: Page) {
  await page.addInitScript(() => Object.defineProperty(window, 'showDirectoryPicker', {
    value: () => navigator.storage.getDirectory(),
  }))
  await page.goto(server.url + '#home')
  await home(page)
  const original = gamePackage(filename, markerParts.map(part => {
    const side = markerSide(part)
    return { path: paths[part], format: 'DXT1', mips: 'full',
      image: { width: side, height: side, rgba: new Uint8Array(side * side * 4).fill(255) } }
  }))
  await page.evaluate(async ({ name, data }) => {
    const root = await navigator.storage.getDirectory()
    const textures = await root.getDirectoryHandle('SysTextures', { create: true })
    const handle = await textures.getFileHandle(name, { create: true })
    const stream = await handle.createWritable()
    await stream.write(Uint8Array.from(atob(data), c => c.charCodeAt(0)))
    await stream.close()
  }, { name: filename, data: Buffer.from(original).toString('base64') })
  const matches = async (expected: Uint8Array<ArrayBuffer>) => {
    const actual = await page.evaluate(async name => {
      const root = await navigator.storage.getDirectory()
      const textures = await root.getDirectoryHandle('SysTextures')
      const file = await (await textures.getFileHandle(name)).getFile()
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())))
    }, filename)
    assert.deepEqual(actual, Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', expected))))
  }
  const q = (selector: string) => page.locator(selector)
  const apply = async (state: string) => {
    await q('#apply').click()
    await q('dialog[open] [value=ok]').click()
    await q('body[data-client=' + state + ']').waitFor()
    await q('#busy').waitFor({ state: 'hidden' })
  }
  await q('header [data-action=folder]').click()
  await q('header [data-action=refresh]').waitFor()
  await q('#busy').waitFor({ state: 'hidden' })
  assert.equal(page.workers().length, 0)
  await page.reload()
  await q('#tools:not([inert]) [data-action=refresh]').waitFor()
  assert.equal(page.workers().length, 0)
  await q('.mod-card[href="#marker"]').click()
  await q('[data-marker-side=live]').waitFor()
  await q('label.marker-card:has(input[value=orbit])').click()
  await q('#enabled').check()
  await apply('applied')
  const expected = openMarker(original).build({ ...markerDefaults, preset: 'orbit' })
  await matches(expected.slice())
  // Reload on home: the journal still has to participate in a full rollback.
  await q('nav [href="#home"]').click()
  await page.reload()
  await q('body[data-client=applied]').waitFor()
  await q('.mod-card[href="#marker"]').click()
  await q('#enabled').uncheck()
  await apply('base')
  await matches(original)
}

const server = await servePages()
const errors: string[] = []
function watch(page:Page) {
  page.setDefaultTimeout(20000)
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{ if (message.type() === 'error') errors.push(message.text()) })
  page.on('request',req=>{
    if (/^https?:/.test(req.url()) && !req.url().startsWith(server.url)) errors.push(req.url())
  })
  page.on('response',resp=>{ if (resp.status() >= 400) errors.push(resp.status()+' '+resp.url()) })
  return page
}

async function home(page:Page) {
  const covers = page.locator('.mod-card img')
  await covers.first().waitFor()
  assert.equal(await covers.count(),mods.length)
  await covers.evaluateAll(images=>Promise.all(images.map(img=>(img as HTMLImageElement).decode())))
}

try {
  const browser = await chromium.launch({
    channel:process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium'),
    args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  })
  try {
    const options = {viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'reduce'} as const
    const context = await browser.newContext(options)
    const page = watch(await context.newPage())
    await page.goto(server.url+'#home')
    await home(page)
    const cold = server.hits.reduce((n,hit)=>n+hit.bytes,0)
    console.log('Home (gzip):',cold,'bytes in',server.hits.length,'requests')
    assert(cold <= 500*1024,'Initial transfer exceeds 500 KiB: '+cold)
    for (const mod of mods) {
      await page.locator('.mod-card[href="#'+mod+'"]').click()
      await preview(page,mod)
      assert.deepEqual(errors,[],mod)
      await page.locator('.back[href="#home"]').click()
      await home(page)
    }

    // A second document reuses HTTP cache, not the old document's module map.
    // Do this before request interception, which disables Playwright's cache.
    const last = server.hits.length
    const warm = watch(await context.newPage())
    await warm.goto(server.url+'#theme')
    await preview(warm,'theme')
    assert.deepEqual(server.hits.slice(last).filter(hit=>hit.path !== '/ProAtHome/'),[])
    // The portable build has a single reference archive. Exercise every
    // renderer with the web manifest too, including the deferred atlases.
    const windows = warm.locator('[data-stage=window]')
    const ids = await windows.locator('option').evaluateAll(nodes=>
      nodes.map(n=>(n as HTMLOptionElement).value).filter(Boolean))
    for (const button of await warm.locator('button[data-scene]').all()) {
      await button.click()
      await warm.locator('.theme-stage[data-ready=true]').waitFor()
    }
    for (const scene of ids) {
      await windows.selectOption(scene)
      await warm.locator('.theme-stage[data-ready=true]').waitFor()
      assert.equal(await windows.inputValue(),scene)
    }
    assert.equal(errors.length,0,errors.join('\n'))
    await context.close()

    const race = watch(await browser.newPage(options))
    await race.goto(server.url+'#systemMessages')
    await preview(race,'systemMessages')
    await race.locator('.back[href="#home"]').click()
    await home(race)
    // Hold an actual lazy import until the user has left the editor. Its
    // completion must not overwrite the current screen or rebind controls.
    let release!: () => void
    const gate = new Promise<void>(resolve=>{release = resolve})
    await race.route('**/*.js',async route=>{
      await gate
      await route.continue()
    },{times:1})
    try {
      const [pending] = await Promise.all([
        race.waitForRequest('**/*.js'),
        race.locator('.mod-card[href="#theme"]').click(),
      ])
      // The held entry is counted only on completion. Its dependencies can
      // still finish in parallel; the route must remain navigable meanwhile.
      await race.waitForFunction(() => {
        const bar = document.querySelector<HTMLProgressElement>('main [role=status] progress')
        return bar && bar.value > 0 && bar.value < bar.max
      })
      await race.locator('nav [href="#home"]').click()
      await home(race)
      release()
      // Join this same module's evaluation rather than sleeping for the network.
      await race.evaluate(async url=>{
        await import(url)
        await new Promise(resolve=>requestAnimationFrame(resolve))
      },pending.url())
      assert.equal(new URL(race.url()).hash,'#home')
      assert.equal(await race.locator('.mod-card').count(),mods.length)
      await race.locator('.mod-card[href="#theme"]').click()
      await preview(race,'theme')
    } finally {
      release()
    }
    await race.close()

    // The idle queue must work without running a worker or accessing a folder.
    // Run a metered context alongside the normal one over the same idle period.
    const metered = watch(await browser.newPage(options))
    await metered.addInitScript(() => Object.defineProperty(navigator, 'connection', {
      value: { effectiveType:'4g', saveData:true },
    }))
    await metered.goto(server.url+'#home')
    await home(metered)
    const speculative: string[] = []
    metered.on('request',req=>speculative.push(req.url()))
    const idle = watch(await browser.newPage(options))
    await idle.addInitScript(() => Object.defineProperty(navigator, 'connection', {
      value: { effectiveType:'4g', saveData:false },
    }))
    await idle.goto(server.url+'#home')
    await home(idle)
    const first = await idle.waitForRequest('**/*.js')
    await first.response()
    assert.equal(idle.workers().length,0)
    assert.deepEqual(speculative,[])
    await metered.close()
    await idle.locator('.mod-card[href="#bars"]').click()
    await preview(idle,'bars')
    await idle.close()

    // A cached document can still reference a chunk removed by a later Pages
    // deployment. Simulate one such 404 and confirm reload keeps the deep link.
    const recovery = await browser.newPage(options)
    recovery.on('pageerror',error=>errors.push(error.message))
    await recovery.goto(server.url+'#home')
    await home(recovery)
    await recovery.route('**/*.js',route=>route.fulfill({status:404}),{times:1})
    await recovery.locator('.mod-card[href="#skillIcons"]').click()
    const reload = recovery.locator('main [role=alert] [data-action=reload]')
    await reload.waitFor()
    assert.equal(new URL(recovery.url()).hash,'#skillIcons')
    await reload.click()
    await preview(recovery,'skillIcons')
    assert.deepEqual(errors,[])
    await folderRoundTrip(watch(await browser.newPage(options)))
    assert.deepEqual(errors,[])
    console.log('Pages:',mods.length,'previews, direct links, warm cache, stale navigation, 404 recovery and UTX apply/restore OK')
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
