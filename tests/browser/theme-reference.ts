// Optional calibration against the user's Scryde capture. No game access,
// screenshot substitution, automatic template alignment or scaled samples.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { decode } from 'fast-png'
import { chromium } from 'playwright'
import { signsLayout } from '../../tools/studio/scene-signs.ts'
import { specialLayout } from '../../tools/studio/scene-special.ts'
import { communityLayout } from '../../tools/studio/scene-community.ts'
import { exchangeLayout } from '../../tools/studio/scene-exchange.ts'
import { dialogGeometry } from '../../tools/studio/scene-dialogs.ts'
import { craftLayout } from '../../tools/studio/scene-crafting.ts'
import { commerce } from '../../tools/studio/scene-commerce.ts'
import { mapLayout } from '../../tools/studio/scene-map.ts'
import { rewardLayout } from '../../tools/studio/scene-rewards.ts'
import { extraLayout } from '../../tools/studio/scene-extra-panels.ts'
import { materials, stockPixels } from '../../src/theme/materials.ts'
import { previewMaterial } from '../../src/theme/index.ts'
import { themeDefaults, themePresets } from '../../src/theme/settings.ts'

const root = process.argv[2]
if (!root) throw Error('Pass the Scryde analysis folder, not the live game directory')
async function pinned(path: string, hash: string) {
  const b = await readFile(resolve(root!, path))
  assert.equal(createHash('sha256').update(b).digest('hex'), hash, path)
  return b
}
const shot = decode(await pinned('Исходники/L2UI_CT1/art/interface-reference.png',
  '7e0160a6698a2d3cf4c545f433a0326a28b03046e35e2eb4c04f93e60bd2a384'))
const layout = await pinned('Haste_1086_Static/build/original/layout.bin',
  '1704d6d5ee0d11416772112def1b392088a491d76674753ca196e1d343448317')

// [scene, XDAT name and offset, capture left/top, client width/height, preview left/top]
const windows = [
  ['inventory', 'InventoryWnd', 505891, 1164, 426, 554, 394, 165, 70],
  ['windows', 'ActionWnd', 64411, 615, 34, 300, 524, 32, 5],
  ['windows', 'MagicSkillWnd', 689730, 937, 43, 260, 510, 370, 12],
  ['windows', 'SystemMenuWnd', 1714296, 1727, 503, 164, 376, 668, 79],
  ['controls', 'QuestTreeWnd', 1222919, 317, 125, 272, 444, 116, 45],
  ['controls', 'ClanWnd', 308290, 361, 606, 329, 404, 439, 65],
] as const
// The compact name lengths include NUL. The parent field is empty on
// top-level windows but populated on ExtraShortcutWnd_10_A/B. Read the
// actual two size flags, not a byte-pattern match somewhere in the record.
function client(name: string, offset: number) {
  let pos = offset
  function readString() {
    const n = layout[pos++]!
    assert(n < 64, name + ': long or non-ASCII XDAT field')
    if (!n) return ''
    assert.equal(layout[pos + n - 1], 0)
    pos += n
    return layout.toString('ascii', pos - n, pos - 1)
  }
  assert.equal(readString(), name)
  readString()
  pos += 8
  readString()
  readString()
  readString()
  pos += 8
  assert.equal(layout.readInt32LE(pos), 1, name + ' sized')
  assert.equal(layout.readInt32LE(pos + 4), 1, name + ' absolute')
  return [layout.readInt32LE(pos + 8), layout.readInt32LE(pos + 12)] as const
}

const records = { ...signsLayout, ...specialLayout, ...communityLayout, ...exchangeLayout, ...craftLayout, ...mapLayout, ...rewardLayout, ...extraLayout }
const named = {
  OptionWnd: dialogGeometry.options, NPCDialogWnd: dialogGeometry.npc, DetailStatusWnd: dialogGeometry.character,
  PostBoxWnd: commerce.post, PostDetailWnd_General: commerce.letter, PostWriteWnd: commerce.compose,
  PostReceiverListWnd: commerce.contacts, ShopWnd: commerce.store, TradeWnd: commerce.exchange,
  WarehouseWnd: commerce.warehouse,
}
for (const [name, [offset, w, h]] of Object.entries(records)) {
  assert.deepEqual(client(name, offset), [w, h], name)
}
for (const [name, { offset, width, height }] of Object.entries(named)) {
  assert.deepEqual(client(name, offset), [width, height], name)
}
console.log('Additional Scryde layout records checked:', Object.keys(records).length + Object.keys(named).length)

const browser = await chromium.launch({ channel: process.env.PAH_BROWSER ?? 'msedge', headless: true })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1540, height: 900 } })
  await page.goto(pathToFileURL(resolve('dist/ProAtHome.html')).href + '#theme')
  await page.locator('[data-side=stock]').click()
  await page.locator('[data-stage=scale]').selectOption('1')
  let points = 0, errors = 0
  for (const scene of ['windows', 'inventory', 'controls', 'overview']) {
    await page.locator('[data-scene=' + scene + ']').click()
    await page.locator('.theme-stage[data-ready=true]').waitFor()
    const png = await page.locator('canvas[data-stage=image]').evaluate((c: HTMLCanvasElement) => c.toDataURL())
    const frame = decode(Buffer.from(png.split(',')[1]!, 'base64'))
    const dx = Math.floor((frame.width - 900) / 2), dy = Math.floor((frame.height - 550) / 2)
    // Only opaque material pixels are comparable: the sky, names, map,
    // inventory contents and configured client font are intentionally different.
    function sample(title: string, path: string, ox: number, oy: number, px: number, py: number,
      x0: number, y0: number, x1: number, y1: number, threshold = 255) {
      const m = materials.find(t => t.path === path)!
      const raw = stockPixels(m)
      let n = 0, delta = 0
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) {
        if (raw[(v * m.width + u) * 4 + 3]! < threshold) continue
        const src = ((oy + v) * shot.width + ox + u) * shot.channels
        const dst = ((py + v) * frame.width + px + u) * frame.channels
        for (let c = 0; c < 3; c++) delta += Math.abs(shot.data[src + c]! - frame.data[dst + c]!)
        n++
      }
      const error = delta / (3 * n)
      console.log(title, n, error.toFixed(3))
      assert(n > 5 && error <= 1, title + ' RGB MAE: ' + error)
      errors += delta
      points += n
    }
    for (const [view, name, offset, sx, sy, w, h, x, y] of windows) {
      if (scene !== view) continue
      assert.deepEqual(client(name, offset), [w, h], name + ' client extent')
      const left = dx + x, top = dy + y
      const center = Math.floor((w + 16) / 2) - 64
      const close = w + 16 - 33
      sample(name + ' left', 'Frames.Frame_DF_Hor_Large_Left', sx, sy, left, top, 0, 0, 25, 38)
      sample(name + ' crest', 'Frames.Frame_DF_Hor_Large_Center', sx + center, sy, left + center, top, 8, 0, 120, 20)
      const back = 'Windows.Windows_DF_Large_Bg' + (name === 'ActionWnd' || name === 'SystemMenuWnd' ? '_Darker' : '')
      sample(name + ' frame joint', back, sx, sy + 38, left, top + 38, 0, 0, 18, 27)
      const foot = h + 17 - 128
      sample(name + ' lower corner', back, sx, sy + foot, left, top + foot, 0, 98, 25, 128)
      // The bag in the reference overlaps the lower right of MagicSkillWnd.
      if (name !== 'MagicSkillWnd') sample(name + ' right corner', back,
        sx + w - 112, sy + foot, left + w - 112, top + foot, 100, 102, 128, 128)
      sample(name + ' close', 'Frames.Frame_CloseBtn', sx + close, sy + 10, left + close, top + 10, 0, 0, 32, 32, 205)
    }
    if (scene === 'overview') {
      const right = frame.width - 205
      sample('Radar plus', 'RadarMap.RadarMap_DF_PlusBtn', 1739, 50, right + 36, 19, 5, 5, 15, 15)
      sample('Radar minus', 'RadarMap.RadarMap_DF_MinusBtn', 1756, 35, right + 53, 4, 5, 5, 15, 15)
      sample('Radar options', 'RadarMap.RadarMap_DF_OptionBtn', 1876, 41, right + 173, 10, 6, 6, 21, 21)
      for (let i = 0; i < 5; i++) for (const [key, y] of [['Up', 1], ['Down', 23]] as const) {
        sample('Page ' + (5 - i) + ' ' + key, 'ShortcutWnd.' + key, 727, 841 + 38 * i + y,
          Math.floor((frame.width - 494) / 2) + 16, frame.height - 190 + 38 * i + y, 0, 0, 14, 14)
      }
    }
  }
  console.log('Captured pixels:', points, 'Mean RGB difference:', (errors / (points * 3)).toFixed(4))

  // Compare the actual 1:1 stage against each preset's own UTX texels, not
  // against the old bronze ornaments. Use only fully covered texels, away
  // from labels. Left/right and bottom corners constrain both dimensions;
  // the middle crest and close mark independently constrain the title.
  await page.locator('#enabled').check()
  await page.locator('[data-side=result]').click()
  await page.locator('[data-stage=scale]').selectOption('1')
  const stage = page.locator('canvas[data-stage=image]')
  // The translucent HUD is composited over Sky City. Render the original
  // artwork separately; never sample a "background" through the game UI.
  await page.locator('[data-scene=overview]').click()
  await page.locator('.theme-stage[data-ready=true]').waitFor()
  const sky = await readFile(resolve('assets/theme/backdrops/sky.webp'))
  const skyPng = await stage.evaluate(async (c: HTMLCanvasElement, src: string) => {
    const image = new Image()
    image.src = src
    await image.decode()
    const canvas = document.createElement('canvas')
    const { width: w, height: h } = c
    canvas.width = w
    canvas.height = h
    // The lower quarter of the square atlas is padding. Center-crop the
    // upper 1024 × 768 area to cover the actual 1:1 viewport.
    const k = Math.max(w / 1024, h / 768)
    const sw = w / k, sh = h / k
    canvas.getContext('2d')!.drawImage(image, (1024 - sw) / 2, (768 - sh) / 2, sw, sh, 0, 0, w, h)
    return canvas.toDataURL()
  }, 'data:image/webp;base64,' + sky.toString('base64'))
  const backdrop = decode(Buffer.from(skyPng.split(',')[1]!, 'base64'))
  const variants = new Map<string, Set<string>>()
  for (const preset of themePresets) {
    await page.locator('.theme-card:has([data-preset=' + preset + '])').click()
    await page.locator('#saved[data-saved=true]').waitFor({ state: 'attached' })
    const theme = { ...themeDefaults, preset }
    const material = (path: string) => {
      const m = materials.find(t => t.path === path && (t.file === 'bars' || path === 'Frames.Frame_CloseBtn'))
      assert(m, path)
      return { w: m.width, rgba: previewMaterial(m, theme) }
    }
    const rail = 'Frames.Frame_DF_Hor_Large_'
    const capL = material(rail + 'Left'), capR = material(rail + 'Right')
    const crest = material(rail + 'Center'), bar = material(rail + 'Tile'), close = material('Frames.Frame_CloseBtn')
    const normal = material('Windows.Windows_DF_Large_Bg'), dark = material('Windows.Windows_DF_Large_Bg_Darker')
    let checked = 0
    for (const scene of ['windows', 'inventory', 'controls']) {
      await page.locator('[data-scene=' + scene + ']').click()
      await page.locator('.theme-stage[data-ready=true]').waitFor()
      const data = await stage.evaluate((c: HTMLCanvasElement) => {
        if (c.width !== c.clientWidth || c.height !== c.clientHeight) throw Error('Scaled stage')
        return c.toDataURL()
      })
      const frame = decode(Buffer.from(data.split(',')[1]!, 'base64'))
      const dx = Math.floor((frame.width - 900) / 2), dy = Math.floor((frame.height - 550) / 2)
      for (const [view, name, offset, , , , , x, y] of windows) {
        if (scene !== view) continue
        const [cw, ch] = client(name, offset)
        const w = cw + 16, h = ch + 17, center = Math.floor(w / 2) - 64
        const bg = name === 'ActionWnd' || name === 'SystemMenuWnd' ? dark : normal
        function probe(key: string, tex: typeof bar, tx: number, ty: number,
          sx: number, sy: number, width: number, height: number) {
          let n = 0, delta = 0
          for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
            const src = ((sy + j) * tex.w + sx + i) * 4
            if (tex.rgba[src + 3] !== 255) continue
            const dst = ((dy + y + ty + j) * frame.width + dx + x + tx + i) * frame.channels
            for (let c = 0; c < 3; c++) delta += Math.abs(frame.data[dst + c]! - tex.rgba[src + c]!)
            n++
          }
          const error = delta / (3 * n)
          assert(n > 5 && error <= 1, preset + ' ' + name + ' ' + key + ' RGB MAE: ' + error)
          checked += n
        }
        probe('left', capL, 0, 0, 0, 0, 24, 38)
        probe('right', capR, w - 8, 0, 24, 0, 8, 38)
        probe('crest', crest, center, 0, 0, 0, 128, 19)
        // Check directly on both sides of the four seams as well as the
        // rail itself. At 180px (menu) the 32px caps overlap the crest.
        if (center > 32) {
          probe('left rail', bar, 32, 0, 0, 0, 4, 38)
          probe('left cap end', capL, 30, 16, 30, 16, 2, 4)
          probe('left rail end', bar, center - 2, 16, 2, 16, 2, 4)
        }
        if (w - center > 160) {
          probe('right rail', bar, w - 36, 0, 0, 0, 4, 38)
          probe('right rail start', bar, center + 128, 16, 0, 16, 2, 4)
          probe('right cap start', capR, w - 32, 16, 0, 16, 2, 4)
        }
        probe('close', close, w - 33, 10, 0, 0, 32, 32)
        probe('left joint', bg, 0, 38, 0, 0, 12, 27)
        probe('right joint', bg, w - 12, 38, 116, 0, 12, 27)
        // The equipment backdrop and the trash icon reach the inside of
        // both bottom corners. Probe the outside strips and the foot only.
        probe('lower left', bg, 0, h - 30, 0, 98, 8, 30)
        probe('lower right', bg, w - 8, h - 30, 120, 98, 8, 30)
        probe('foot', bg, 10, h - 8, 10, 120, 22, 8)
      }
    }
    console.log(preset, 'six full window extents:', checked, 'opaque pixels')
    await page.locator('[data-scene=overview]').click()
    await page.mouse.move(0, 0)
    await page.locator('.theme-stage[data-ready=true]').waitFor()
    const png = await stage.evaluate((c: HTMLCanvasElement) => c.toDataURL())
    const frame = decode(Buffer.from(png.split(',')[1]!, 'base64'))
    const left = Math.floor((frame.width - 494) / 2)
    assert.deepEqual([frame.width, frame.height], [backdrop.width, backdrop.height], preset + ' overview size')
    function hud(path: string, x: number, y: number, w: number, h: number, opaque = false, start = 0) {
      const m = materials.find(t => t.path === path)
      assert(m, path)
      const rgba = previewMaterial(m, theme)
      const samples: number[] = []
      let error = 0
      // The chat grip overlays the left edge of the top strip.
      for (let j = 0; j < h; j++) for (let i = start; i < w; i++) {
        const src = (j * m.width + i) * 4
        const a = rgba[src + 3]! / 255
        if (!a || (opaque && a < 1)) continue
        const pixel = (frame.height + y + j) * frame.width + x + i
        for (let c = 0; c < 3; c++) {
          const actual = frame.data[pixel * frame.channels + c]!
          const background = backdrop.data[pixel * backdrop.channels + c]!
          samples.push(actual)
          error += Math.abs(actual - (a * rgba[src + c]! + (1 - a) * background))
        }
      }
      const mae = error / samples.length
      assert(samples.length >= 30 && mae < 1.1, preset + ' ' + path + ' RGB MAE: ' + mae)
      if (!variants.has(path)) variants.set(path, new Set())
      variants.get(path)!.add(createHash('sha256').update(Buffer.from(samples)).digest('hex'))
    }
    hud('ChatWnd.chatting_system', 0, -207, 4, 18)
    hud('ChatWnd.chatting_back2', 0, -185, 348, 7, false, 32)
    hud('ChatWnd.chatting_tab1', 22, -44, 64, 20, true)
    hud('ChatWnd.chatting_tab2', 86, -44, 64, 20, true)
    hud('ChatWnd.chatting_fontsize1', 5, -38, 14, 14, true)
    hud('AutoShotItemWnd.header_weapon', left + 16, -214, 14, 14)
    hud('AutoShotItemWnd.shotbg_WeaponWarrior', left + 36, -220, 28, 28)
  }
  for (const [path, seen] of variants) {
    assert.equal(seen.size, themePresets.length, path + ' distinct rendered presets')
    console.log(path, seen.size, 'presets verified at 1:1')
  }
} finally { await browser.close() }
