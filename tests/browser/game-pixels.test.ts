import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { decode } from 'fast-png'
import { mods, type Mod } from '../../src/studio/mods.ts'

const sizes = [[320,640],[390,844],[768,1024],[1024,768],[1280,720],[1366,768],[1920,1080]] as const
const browser = await chromium.launch({ channel:process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium') })
try {
  const page = await browser.newPage({offline:true,viewport:{width:1366,height:768},reducedMotion:'reduce'})
  page.setDefaultTimeout(7500)
  const errors:string[] = []
  page.on('pageerror',error => errors.push(error.message))
  const q = (selector:string) => page.locator(selector)
  await page.goto(pathToFileURL('dist/ProAtHome.html').href)

  // Select by feature, not by the rendering class: a missing opt-in must fail.
  const samples: Record<Mod,string> = {
    systemMessages:'.msg-stage canvas',
    cooldown:'.skill img,.skill canvas', targets:'.nameplate canvas,.emblem canvas',
    bars:'.bars-example canvas', theme:'.stage-picture canvas', marker:'.marker-preview canvas',
    highlights:'.hl-preset canvas,.hl-compare canvas', skillIcons:'.si-tile img[src],.si-artbox canvas,.si-types canvas',
    macros:'#mc canvas', triggers:'[data-tr-id] img[src], [data-tr-pick] img[src], .tr-hud canvas[data-ready=true]',
  }
  async function check(mod:Mod, selector = samples[mod]) {
    await q(selector).first().waitFor({state:'attached'})
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height})
      const failures = await page.evaluate(async ({mod,selector}) => {
        await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))
        const bad = new Set<string>()
        const report = (msg:string) => bad.add(msg)
        const pictures = [...document.querySelectorAll<HTMLCanvasElement|HTMLImageElement>(selector)]
        await Promise.all(pictures.map(p => p instanceof HTMLImageElement && p.src ? p.decode() : null))
        let visible = 0
        for (const node of pictures) {
          const rect = node.getBoundingClientRect()
          if (!rect.width || !rect.height) continue
          visible++
          const w = node instanceof HTMLImageElement ? node.naturalWidth : node.width
          const h = node instanceof HTMLImageElement ? node.naturalHeight : node.height
          const name = node.parentElement!.className + ' ' + w + '×' + h + ' → ' + rect.width + '×' + rect.height
          if (mod === 'systemMessages') {
            if (w !== Math.round(rect.width * devicePixelRatio) || h !== Math.round(w * 9 / 16)) report(name)
          } else if (mod === 'marker') {
            if (w !== 2*node.clientWidth || h !== 2*node.clientHeight) report(name)
          } else if (mod === 'theme' || mod === 'bars') {
            if (w !== rect.width || h !== rect.height) report(name)
          } else {
            const scale = rect.width/w
            if (!Number.isInteger(scale) || scale < 1 || rect.height !== h*scale ||
                getComputedStyle(node).imageRendering !== 'pixelated') report(name)
            if (node.matches('[data-hl-detail]') && scale !== Number(document.querySelector<HTMLSelectElement>('[data-hl-zoom]')!.value))
              report('Selected zoom is not honoured: ' + name)
            if (node.closest('.si-tile,.si-types,.sd-list,.sb-picked,.sd-frames,.sd-pair,.mc-grid,.mc-choices,.mc-strip') &&
                scale !== 1) report('Expected 1:1: ' + name)
            if (node.closest('.si-artbox,.sd-zoom,.mc-pair,.hl-preset,.hl-compare>div,.sd-frames button') &&
                rect.width > node.parentElement!.clientWidth + 1) report('Clipped: ' + name)
          }
        }
        if (!visible) report('Missing: ' + selector)
        for (const el of document.querySelectorAll('main,#content,dialog[open],.si-results,.sd-options,.hl-presets,.hl-compare,.variants'))
          if (el.scrollWidth > el.clientWidth + 1) report('Overflow: ' + (el.id || el.className || el.tagName))
        return [...bad]
      },{mod,selector})
      if (failures.length) errors.push(mod+' '+width+'×'+height+': '+failures.join('; '))
    }
  }

  // A correct box size alone does not catch smoothing, clipping or a badge
  // covering part of a sprite. Compare actual opaque pixels on screen at DPR 1.
  async function checkSkillPixels() {
    const tile = q('.si-results [aria-pressed=true] img').first()
    const pixels = await tile.evaluate(async (img:HTMLImageElement) => {
      await img.decode()
      const ctx = new OffscreenCanvas(img.naturalWidth,img.naturalHeight).getContext('2d')!
      ctx.drawImage(img,0,0)
      return [...ctx.getImageData(0,0,img.naturalWidth,img.naturalHeight).data]
    })
    const size = Math.sqrt(pixels.length/4)
    const screen = decode(await page.screenshot())
    for (const element of [tile,q('.si-artbox canvas[data-old]'),q('.si-artbox[data-next] canvas')]) {
      const box = await element.boundingBox()
      assert(box)
      const zoom = box.width/size
      let checked = 0, differences = 0
      for (let y=0;y<box.height;y++) for (let x=0;x<box.width;x++) {
        const src = (Math.floor(y/zoom)*size+Math.floor(x/zoom))*4
        if (pixels[src+3] !== 255) continue
        const dest = ((Math.round(box.y)+y)*screen.width+Math.round(box.x)+x)*screen.channels
        checked++
        for (let ch=0;ch<3;ch++) if (screen.data[dest+ch] !== pixels[src+ch]) differences++
      }
      assert(checked > 0)
      assert.equal(differences,0,'Displayed RGB: '+size+'px at '+zoom+'×')
    }
  }

  for (const mod of mods) {
    await page.evaluate(id=>{ location.hash = id },mod)
    await q(samples[mod]).first().waitFor({state:'attached'})
    if (mod === 'theme') await q('[data-stage=scale]').selectOption('1')
    if (mod === 'skillIcons') await q('.si-tile img[src]').first().waitFor()
    await check(mod)
    if (mod === 'cooldown') {
      // Fallback fonts differ between Chromium on Linux and Edge on Windows.
      // Exercise wider labels even when the host happens to have narrow metrics.
      await page.setViewportSize({width:320,height:640})
      const style = await page.addStyleTag({content:'.variants label{letter-spacing:1px}'})
      const overflow = await q('.variants, .variants .variant').evaluateAll(nodes =>
        nodes.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.textContent?.trim()))
      await style.evaluate(el=>el.parentNode?.removeChild(el))
      assert.deepEqual(overflow, [], 'Cooldown choices must fit with wider labels')
    }
    if (mod === 'targets') {
      await q('[data-scale="2"]').click()
      await check(mod)
    } else if (mod === 'highlights') {
      for (const track of ['shot','flash']) {
        await q('[data-hl-track='+track+']').click()
        await q('#hl-settings[data-track='+track+'] canvas').first().waitFor()
        await check(mod)
      }
      await q('[data-hl-zoom]').selectOption('4')
      await check(mod)
      await q('[data-hl-vertical]').check()
      await check(mod)
    } else if (mod === 'triggers') {
      await q('.tr-hud [data-zoom="2"]').click()
      await check(mod)
    } else if (mod === 'skillIcons') {
      await checkSkillPixels()
      await q('[data-layout=list]').click()
      await check(mod)
      await q('[data-layout=grid]').click()
      await q('[data-tab=talents]').click()
      await q('[data-entry=t0]').click()
      await q('.si-artbox canvas[width="64"]').first().waitFor()
      await check(mod)
      await checkSkillPixels()
      await q('[data-do=edit]').click()
      await check(mod,'dialog.si-design[open] canvas')
      await page.keyboard.press('Escape')
      await q('[data-batch-toggle]').click()
      await q('[data-entry=t0]').click()
      await check(mod,'.sb-picked img[src]')
      await q('[data-batch-edit]').click()
      await check(mod,'dialog.si-design[open] canvas')
      await page.keyboard.press('Escape')
    }
    console.log(mod, sizes.length, 'viewports')
  }
  await page.evaluate(()=>{ location.hash = 'sets' })
  await check('cooldown','.thumbnail img,.thumbnail canvas')
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}
