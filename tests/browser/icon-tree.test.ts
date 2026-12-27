import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { professionGraph } from '../../src/skills/professions.ts'

const graph = professionGraph('scryde-x-2027')
const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
const browser = await chromium.launch({channel,headless:true})
try {
  const page = await browser.newPage({offline:true,viewport:{width:1440,height:810}})
  const errors:string[] = []
  page.on('pageerror',err => errors.push(err.message))
  page.setDefaultTimeout(5000)
  await page.goto(pathToFileURL(resolve('dist/ProAtHome.html')).href + '#skillIcons')
  const q = (s:string) => page.locator(s)
  const open = () => q('.si-tree-open').click()
  const modal = q('dialog.si-classes[open]')
  const count = () => q('.si-results [data-entry]').count()
  const race = (key:string) => q('[data-race="' + key + '"]').click()
  const checkPortraits = async (selector:string) => {
    const invalid = await q(selector).evaluateAll(async nodes => {
      const portraits = nodes.map(n => n as HTMLImageElement)
      await Promise.all(portraits.map(img => img.decode()))
      return portraits.filter(img => {
        const {width,height} = img.getBoundingClientRect()
        return img.naturalWidth !== 32 || img.naturalHeight !== 32 ||
          width !== 32 || height !== 32 || getComputedStyle(img).imageRendering !== 'pixelated'
      }).map(img => img.closest('[data-job]')?.getAttribute('data-job') || 'filter')
    })
    assert.deepEqual(invalid,[],'Class portraits should be native 32px in ' + selector + ': ' + invalid.join(', '))
  }
  await q('[data-entry]').first().waitFor()
  const initial = await count()
  assert.equal(initial,1085)
  const category = q('.si-filter [data-type]')
  const cast = q('.si-filter [data-cast]')
  for (const [kind,total] of Object.entries({magic:542,physical:462,music:46,other:35})) {
    await cast.selectOption(kind)
    assert.equal(await count(),total)
  }
  await cast.selectOption('magic')
  await category.selectOption('DEBUFF')
  assert.equal(await count(),160)
  await category.selectOption('BUFF')
  assert.equal(await count(),192)
  await cast.selectOption('music')
  assert.equal(await count(),46)
  await cast.selectOption('physical')
  await category.selectOption('TOGGLE')
  assert.equal(await count(),39)
  await category.selectOption('PASSIVE')
  assert.ok(await cast.isHidden())
  assert.equal(await count(),453)
  const ids = () => q('.si-results [data-entry]').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-entry')))
  const passiveIds = new Set(await ids())
  await category.selectOption('GRANT')
  assert.equal(await count(),52)
  assert.ok((await ids()).every(id => !passiveIds.has(id)))
  await q('[data-tab=talents]').click()
  assert.ok(await cast.isHidden())
  assert.equal(await count(),346)
  await q('[data-tab=skills]').click()
  assert.equal(await cast.inputValue(),'')
  assert.equal(await count(),initial)
  assert.ok((await ids()).every(id => !passiveIds.has(id)))
  assert.equal(await category.locator('option[value=OTHER],option[value=SPECIAL]').count(),0)
  await open()
  await q('[data-find=job]').fill('Wild Rose')
  await q('[data-find=job]').press('Enter')
  await modal.waitFor({state:'detached'})
  assert.match(await q('.si-status').innerText(),/Дерево изучения неполное/)
  const rose = new Set(await ids())
  for (const id of [93863,93864,93865,93866,93995,93996]) assert(rose.has('s'+id),String(id))
  assert(!rose.has('s1047'))
  await q('.si-job-clear').click()
  await open()
  await q('[data-find=job]').fill('Shillien Elder')
  await q('[data-find=job]').press('Enter')
  await modal.waitFor({state:'detached'})
  await category.selectOption('HEAL')
  const heals = new Set(await ids())
  for (const id of [1011,1015,1027,1216,1217,1219,1401,1402,1553,92890]) assert.ok(heals.has('s'+id))
  for (const id of [1402,92890]) {
    const badge = q('[data-entry=s'+id+'] small')
    await badge.waitFor({state:'visible'})
    assert.equal(await badge.textContent(),'ID '+id)
  }
  assert.ok(!heals.has('s1013') && !heals.has('s1428'))
  await category.selectOption('MP')
  assert.ok((await ids()).includes('s1013') && (await ids()).includes('s1428'))
  await category.selectOption('ATTACK')
  await cast.selectOption('magic')
  assert.ok((await ids()).includes('s1147'))
  await q('[data-entry=s93588]').click()
  assert.match(await q('.si-identity').innerText(),/Атакующие · Дебаффы/)
  await category.selectOption('DEBUFF')
  assert.equal(await q('[data-entry=s93588]').getAttribute('aria-pressed'),'true')
  await q('.si-job-clear').click()
  assert.equal(await q('[data-entry=s1230]').count(),0)
  await category.selectOption('ATTACK')
  await q('[data-entry=s1230]').click()
  assert.match(await q('[data-route="3"]').innerText(),/Дебаффы/)
  await category.selectOption('')
  await cast.selectOption('')
  assert.equal(await count(),initial)
  await open()
  const tabTop = (await q('[data-race]').first().boundingBox())!.y
  const faces = '.si-node > .si-portrait img'
  const seen = new Set<string>()
  for (const key of new Set(graph.all.map(p => p.race))) {
    await race(key)
    await checkPortraits(faces)
    assert.equal((await q('[data-race]').first().boundingBox())!.y,tabTop)
    const images = await modal.locator('.si-node').evaluateAll(async nodes => Promise.all(nodes.map(async n => {
      const img = n.querySelector('img')!
      await img.decode()
      return {id:n.getAttribute('data-job')!,name:n.querySelector('strong')!.textContent,loaded:img.naturalWidth > 0}
    })))
    for (const {id,name,loaded} of images) {
      assert.ok(loaded)
      assert.equal(graph.get(id)!.race,key)
      assert.equal(graph.get(id)!.name,name)
      seen.add(id)
    }
    assert.equal(await count(),initial)
  }
  assert.equal(seen.size,graph.all.length)
  assert.equal(await q('[data-job="136"]').count(),2)
  await page.keyboard.press('Escape')
  await modal.waitFor({state:'detached'})
  assert.equal(await count(),initial)
  await open()
  await q('[data-find=job]').fill('Hierophant')
  await q('[data-find=job]').press('Enter')
  await modal.waitFor({state:'detached'})
  assert.equal(await q('.si-tree-open').innerText(),'Hierophant')
  await checkPortraits('.si-tree-open img')
  assert.ok(await count() < initial)
  await q('[data-do=choose]').click()
  await open()
  await race('dwarf')
  await page.keyboard.press('Escape')
  await modal.waitFor({state:'detached'})
  assert.ok(await q('.si-picker').isVisible())
  await q('.si-picker button').click()
  assert.equal(await q('.si-tree-open').innerText(),'Hierophant')
  await q('.si-job-clear').click()
  assert.equal(await count(),initial)

  for (const width of [1280,1100,800,575,390,320]) {
    await page.setViewportSize({width,height:720})
    await open()
    for (const key of new Set(graph.all.map(p => p.race))) {
      await race(key)
      await checkPortraits(faces)
      const clipped = await modal.evaluate(d => {
        const nodes = [...d.querySelectorAll<HTMLElement>('.si-node,.si-node-text,.si-races,.si-professions,.si-tree-tools')]
        return nodes.filter(n => n.scrollWidth > n.clientWidth + 1 ||
          n.matches('.si-node-text') && n.offsetHeight > n.parentElement!.clientHeight)
          .map(n => n.textContent?.trim().slice(0,50))
      })
      assert.deepEqual(clipped,[],key + ' ' + width + 'px: ' + clipped.join(', '))
    }
    await q('.si-tree-close').click()
    await modal.waitFor({state:'detached'})
  }
  assert.deepEqual(errors,[])
  console.log('Offline class picker: all portraits, race navigation, cancel, search, donor return and responsive layout OK')
} finally { await browser.close() }
