import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { skillInputs } from './skill-inputs.ts'

const inputs = skillInputs()
const files = new Map<string,Uint8Array>()
for (const [dir,names] of [['Scryde',['skillgrp.dat','skillname-e.dat','skillname-ru.dat']],
  ['SysTextures',['Icon.utx','ScrydeIcon.utx']]] as const) {
  for (const [file,bytes] of await inputs.load([...names],dir)) files.set('/' + dir + '/' + file,bytes)
}
const script = await build({ entryPoints:['tools/skill-icons-proof.ts'], globalName:'proof',
  platform:'browser',format:'iife',target:'es2023',bundle:true,write:false })
const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
const context = await chromium.launchPersistentContext('', {channel,offline:true,headless:true})
try {
  const site = 'https://skill-icons.pah.test/'
  await context.route('**/*',route => {
    const url = route.request().url()
    if (url === site) return route.fulfill({ contentType:'text/html',body:'<!doctype html>' })
    const bytes = url.startsWith(site) && files.get(new URL(url).pathname)
    return bytes ? route.fulfill({body:Buffer.from(bytes)}) : route.abort()
  })
  const page = await context.newPage()
  await page.goto(site)
  await page.addScriptTag({content:script.outputFiles[0]!.text})
  const result = await page.evaluate<Awaited<ReturnType<typeof import('./skill-icons-proof.ts').audit>>>('proof.audit()')
  assert.equal(result.restored.length,5)
  const report = {channel,...result,originals:await inputs.verify()}
  await mkdir('test-results/skill-icons',{recursive:true})
  await writeFile('test-results/skill-icons/summary.json',JSON.stringify(report,null,2) + '\n')
  console.log(report)
} finally {
  await context.close()
}
