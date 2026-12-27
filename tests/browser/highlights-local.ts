import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { openUtx } from 'utx-engine'
import { barsDefaults } from '../../src/bars/settings.ts'
import { filename as patch, originalHash as patchHash } from '../../src/bars/vitality-render.ts'
import { defaults, openCooldown } from '../../src/cooldown/index.ts'
import { filename as skill, originalHash as skillHash } from '../../src/cooldown/profile.ts'
import { activationDefaults } from '../../src/highlight/activation.ts'
import { persistentDefaults } from '../../src/highlight/persistent.ts'
import { trackFrames } from '../../src/highlight/profile.ts'
import { changeStyle, highlightDefaults, studioTracks, studioTracksFor, type HighlightSettings } from '../../src/highlight/settings.ts'
import { create, current, editBars, editHighlights, exportSet, fresh } from '../../src/sets/index.ts'
import { openShared } from '../../src/theme/package.ts'
import { fixture } from './studio-fixture.ts'

const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
const skillPath = resolve('fixtures/local/Scryde/SysTextures', skill)
const patchPath = resolve('fixtures/local/Scryde-stock/SysTextures', patch)
const cooldown = { ...defaults, style: 'outline' as const, outlineColor: '#B86F32', finish: 'glow' as const }
const bars = { ...barsDefaults, vitality: { ...barsDefaults.vitality, color: '#46B3A1' } }
const highlights: HighlightSettings = {
  silver: changeStyle('silver', { ...highlightDefaults.silver, enabled: true, preset: 'glint' },
    { ...persistentDefaults('glint'), color: '#608CD7', opacity: 82 }),
  gold: highlightDefaults.gold,
  shot: { ...highlightDefaults.shot, enabled: true, preset: 'comet' },
  flash: changeStyle('flash', { ...highlightDefaults.flash, enabled: true, preset: 'ring' },
    { ...activationDefaults('ring'), accent: '#D5A849', inward: true }),
}
const set = current(editHighlights(editBars(create(fresh(), 'Панель', cooldown, true), bars, true), highlights, true))
// Build the old payload independently of how the current exporter normalizes
// hidden settings. Its former "No highlight" would erase all thirteen frames.
const legacy = JSON.parse(exportSet(set))
assert.equal(legacy.version, 15)
delete legacy.triggers
delete legacy.triggersEnabled
delete legacy.skillIcons
delete legacy.skillIconsEnabled
delete legacy.macros
delete legacy.macrosEnabled
legacy.version = 12
legacy.highlights.gold = { ...highlightDefaults.gold, enabled: true, preset: 'off' }

function assertGoldUnchanged(source: Uint8Array, output: Uint8Array) {
  const frames = trackFrames(openUtx(skill, source), 'gold')
  assert(frames && frames.length === 13)
  for (const texture of frames) {
    const { offset, length } = texture.levels[0]!
    assert.equal(Buffer.compare(source.subarray(offset, offset + length), output.subarray(offset, offset + length)),
      0, 'Unexpected edit: ' + texture.path)
  }
}

// Request the compositions from the SDK directly, independently of the
// browser's per-package planner, worker protocol and deployment journals.
async function expected() {
  const skillBytes = await readFile(skillPath), patchBytes = await readFile(patchPath)
  assert.equal(digest(skillBytes), skillHash)
  assert.equal(digest(patchBytes), patchHash)
  const base = openCooldown(skillBytes)
  const effects = openShared('vitality', patchBytes)
  const skillOutput = await base.build(cooldown, highlights)
  const cooldownOutput = await base.build(cooldown)
  assertGoldUnchanged(skillBytes, skillOutput)
  assertGoldUnchanged(skillBytes, cooldownOutput)
  const skillOnly = digest(cooldownOutput)
  const skillBoth = digest(skillOutput)
  // Unlike the stock folder fixture, this file already has a custom G series.
  // Restoring it to stock instead of leaving it alone is also a regression.
  const custom = Buffer.from(await base.build(null, { ...highlightDefaults,
    gold: { ...highlightDefaults.gold, enabled: true, preset: 'pulse' } }))
  assert.notEqual(digest(custom), skillHash)
  const customBoth = digest(await openCooldown(custom).build(cooldown, highlights))
  assert.notEqual(customBoth, skillBoth)
  const patchOnly = digest(effects.build({ theme: null, gauges: bars }))
  const patchBoth = digest(effects.build({ theme: null, gauges: bars, highlights }))
  const flashOnly = digest(effects.build({ theme: null, gauges: bars,
    highlights: { ...highlights, shot: { ...highlights.shot, enabled: false } } }))
  assert.equal(new Set([skillHash, skillOnly, skillBoth]).size, 3)
  assert.equal(new Set([patchHash, patchOnly, flashOnly, patchBoth]).size, 4)
  return { skillOnly, skillBoth, patchOnly, patchBoth, flashOnly, custom, customBoth }
}
const hashes = await expected()
const site = 'https://highlights.pah.test/'
const html = resolve('dist/ProAtHome.html')
const channel = process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium')
await mkdir('test-results/studio', { recursive: true })
// The SDK fixtures are read-only. Only a disposable browser profile owns
// the folder picker, the "installed" packages, backups and history.
const context = await chromium.launchPersistentContext('', {
  channel, offline: true, headless: true, viewport: { width: 1440, height: 900 },
})
try {
  await context.route(site, route => route.fulfill({ path: html, contentType: 'text/html; charset=utf-8' }))
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => { if (/^https?:/.test(r.url()) && r.url() !== site) errors.push(r.url()) })
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.setDefaultTimeout(60000)
  const q = (selector: string) => page.locator(selector)
  const ready = () => q('#highlights-editor[data-ready=true]').waitFor()
  const idle = () => q('#busy').waitFor({ state: 'hidden' })
  const saved = () => q('#saved[data-saved=true]').waitFor({ state: 'attached' })
  const apply = q('#apply')
  const enabled = q('#enabled')
  const trackSwitch = (id: string) => q('input[data-hl-enable=' + id + ']')
  try {
    await page.goto(site)
    await q('#active-set').waitFor()
    await q('#import').setInputFiles({ name: 'highlights.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)) })
    await q('#sets-list article').nth(1).waitFor()
    await saved()
    await q('nav [href="#home"]').click()
    await q('.mod-card[href="#highlights"]').click()
    await ready()
    assert(await enabled.isChecked())
    assert.equal(await q('[data-hl-track=gold], [data-hl-enable=gold]').count(), 0)
    for (const [file, path, owner, hash] of [
      [skill, { name: skill, mimeType: 'application/octet-stream', buffer: hashes.custom }, 'cooldown', hashes.customBoth],
      [patch, patchPath, 'vitality', hashes.patchBoth],
    ] as const) {
      await q('#open').setInputFiles(path)
      // The file state is the same on the second open. Wait for the new
      // physical filename rather than accepting the previous ready canvas.
      await q('#apply[title="' + file + '"]').waitFor()
      await idle()
      await ready()
      assert.equal(await page.locator('body').getAttribute('data-client'), 'file')
      for (const track of studioTracks) {
        const input = trackSwitch(track)
        assert.equal(await input.isEnabled(), studioTracksFor(owner).some(t => t === track), file + ': ' + track)
      }
      const live = q('[data-hl-side=live]')
      await live.click()
      // Selecting a slot from the absent file must not label stock artwork as
      // an installed frame, or allow clearing saved edits from that file.
      const absent = owner === 'cooldown' ? 'shot' : 'silver'
      await q('[data-hl-track=' + absent + ']').click()
      await ready()
      assert(await live.isHidden())
      assert(await q('[data-hl-reset=' + absent + ']').isDisabled())
      assert.equal(await q('.hl-preset').count(), 0)
      await q('[data-hl-example]').selectOption(owner === 'cooldown' ? '4' : '1')
      await ready()
      await q('[data-hl-track=' + studioTracksFor(owner)[0] + ']').click()
      await ready()
      assert(await live.isVisible())
      assert(await q('.hl-preset').count() > 0)
      const download = page.waitForEvent('download')
      await apply.click()
      const result = await download
      assert.equal(result.suggestedFilename(), file)
      const bytes = await readFile(await result.path())
      if (file === skill) assertGoldUnchanged(hashes.custom, bytes)
      assert.equal(digest(bytes), hash, file + ': standalone differs from SDK')
      await idle()
    }
    const files = await fixture(page)
    await files.install(skillPath)
    await files.install(patchPath)
    await q('header [data-action=folder]').click()
    await q('body[data-client=original]').waitFor()
    await idle()
    await ready()
    await q('[data-hl-side=live]').waitFor()
    assert(await enabled.isChecked())
    for (const track of studioTracks) assert(await trackSwitch(track).isChecked(), track + ': standalone discarded saved state')
    const prompt = async (selector: string, names: string[]) => {
      await q(selector).click()
      await q('dialog[open]').waitFor()
      assert.equal(await q('#modal-heading').innerText(), 'Игра точно закрыта?')
      assert.deepEqual(await q('dialog[open] .buttons button').allTextContents(), ['Да', 'Отмена'])
      const paths = await q('dialog[open] .target').allTextContents()
      assert.equal(paths.length, names.length)
      for (const name of names) assert(paths.some(s => s.includes('SysTextures') && s.includes(name)), name)
    }
    const checkFiles = async (skillExpected: string, patchExpected: string) => {
      assert.equal(await files.hash(skill), skillExpected, skill)
      assert.equal(await files.hash(patch), patchExpected, patch)
    }
    const applyFiles = async (names: string[]) => {
      await saved()
      await prompt('#apply', names)
      await q('dialog[open] [value=ok]').click()
      await q('#apply:disabled').waitFor()
      await idle()
      await ready()
    }
    await prompt('#apply', [skill, patch])
    await q('dialog[open] [value=cancel]').click()
    await idle()
    assert.deepEqual(await files.root(), ['SysTextures'])
    await checkFiles(skillHash, patchHash)
    await applyFiles([skill, patch])
    await checkFiles(hashes.skillBoth, hashes.patchBoth)
    await page.reload()
    await q('body[data-client=applied]').waitFor()
    await idle()
    await ready()
    assert(await apply.isDisabled(), 'Same imported set must not need another write')
    const compare = async (side: string) => q('[data-hl-detail=' + side + ']').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    const seek = async () => {
      await q('[data-hl-time]').evaluate((el: HTMLInputElement) => {
        el.value = '4'
        el.dispatchEvent(new Event('input', {bubbles:true}))
      })
      await ready()
    }
    for (const track of studioTracks) {
      await q('button[data-hl-track=' + track + ']').click()
      await seek()
      assert(await compare('before') === await compare('after'), 'Reopened preview: ' + track)
    }
    await q('button[data-hl-track=shot]').click()
    await trackSwitch('shot').uncheck()
    await seek()
    assert(await compare('before') !== await compare('after'), 'Disabling must show the pending restore')
    await applyFiles([patch])
    await checkFiles(hashes.skillBoth, hashes.flashOnly)
    assert(await trackSwitch('flash').isChecked())
    await enabled.uncheck()
    await applyFiles([skill, patch])
    await checkFiles(hashes.skillOnly, hashes.patchOnly)
    await q('nav [href="#restore"]').click()
    await prompt('[data-action=restore-all]', [skill, patch])
    await q('dialog[open] [value=ok]').click()
    await q('body[data-client=original]').waitFor()
    await idle()
    await checkFiles(skillHash, patchHash)
    assert.equal(await files.iconReads(), 0)
    assert.equal(digest(await readFile(skillPath)), skillHash)
    assert.equal(digest(await readFile(patchPath)), patchHash)
    assert.deepEqual(errors, [])
    console.log('Highlights: legacy v12 preserves stock and custom ToggleEffectG; both standalone exports, OPFS Apply/Cancel, reload, shot-only change, cooldown/vitality retention and rollback OK')
  } catch (error) {
    await page.screenshot({ path: 'test-results/studio/highlights-local-failure.png' })
    console.error((await q('body').innerText()).slice(0, 1300), errors)
    throw error
  }
} finally { await context.close() }
