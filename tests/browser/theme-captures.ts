// Optional, pixel-registered Scryde checks against three real stock captures.
// Nothing is aligned by searching for the closest match: a one-pixel change
// to the renderer must fail even when the same asset is used elsewhere.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { decode } from 'fast-png'
import { chromium } from 'playwright'
import { materials, stockPixels } from '../../src/theme/materials.ts'

type Picture = ReturnType<typeof decode>
const root = resolve(process.argv[2] ?? 'fixtures/local/Scryde-captures')
async function capture(key: string, hash: string) {
  const bytes = await readFile(resolve(root, key + '.png'))
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, key + ': expected the original PNG')
  return decode(bytes)
}
const game = await capture('hud', 'af4f637fba564cf1f3f0e050a87ec111e6be0f3c56682978d4a57d9b7e535191')
const windows = await capture('windows', 'd4b1fcf37edfb6c77c9110819dbd9463208089a9dd31c971becc21bcca2def7c')
const board = await capture('board', '425babebfb4b65dea5b95382d45b4d7af53754e2cfc4e5ccca96e8177f50e991')

let points = 0, checks = 0
function region(screen: Picture, frame: Picture, dx: number, dy: number) {
  // For transparent ornaments compare only the native opaque mask. For
  // content crops use all pixels, including differences due to overlays.
  return (name: string, x: number, y: number, w: number, h: number, tolerance = 0, mask?: string, u0 = 0, v0 = 0) => {
    const m = mask && materials.find(item => item.path === mask)
    if (mask) assert(m, mask)
    const raw = m && stockPixels(m)
    let n = 0, err = 0
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      if (m && raw && raw[4 * ((v + v0) * m.width + u + u0) + 3] !== 255) continue
      assert(x + u + dx >= 0 && x + u + dx < frame.width && y + v + dy >= 0 && y + v + dy < frame.height, name)
      const a = ((y + v) * screen.width + x + u) * screen.channels
      const b = ((y + dy + v) * frame.width + x + dx + u) * frame.channels
      for (let c = 0; c < 3; c++) err += Math.abs(screen.data[a + c]! - frame.data[b + c]!)
      n++
    }
    const error = err / (n * 3)
    assert(n > 5 && error <= tolerance, name + ' at ' + x + ',' + y + ': RGB MAE ' + error + ' > ' + tolerance)
    checks++
    points += n
  }
}

const browser = await chromium.launch({ channel: process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium') })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1540, height: 900 } })
  page.setDefaultTimeout(7500)
  const q = (s: string) => page.locator(s)
  await page.goto(pathToFileURL(resolve('dist/ProAtHome.html')).href + '#theme')
  await q('[data-side=stock]').click()
  await q('[data-stage=scale]').selectOption('1')
  async function scene(id: string) {
    if (id === 'community') await q('[data-stage=window]').selectOption(id)
    else await q('[data-scene=' + id + ']').click()
    await page.mouse.move(0, 0)
    await q('.theme-stage[data-ready=true]').waitFor()
    const png = await q('canvas[data-stage=image]').evaluate((el: HTMLCanvasElement) => {
      if (el.width !== el.clientWidth || el.height !== el.clientHeight) throw Error('Not at 1:1')
      return el.toDataURL()
    })
    return decode(Buffer.from(png.split(',')[1]!, 'base64'))
  }

  const overview = await scene('overview')
  assert.deepEqual([overview.width, overview.height], [1900, 1000])
  const hud = region(game, overview, -8, -31)
  for (const [i, count] of [12, 2, 5, 1, 1].entries()) {
    for (let j = 0; j < count; j++) hud('Effect', 223 + j * 26, 31 + i * 26, 25, 25)
  }
  hud('Effects rail', 207, 155, 16, 8, 0, 'Frames.Frame_DF_Ver_Small_Bottom')
  hud('Class', 855, 80, 38, 38, 2)
  hud('Flag', 858, 127, 32, 18)
  hud('Portrait rim', 851, 76, 46, 46, 0, 'TargetStatusWnd.TargetIcon_Frame')
  hud('Timer', 1577, 48, 32, 32, 5)
  hud('Timer lock', 1700, 70, 15, 15, 0, 'ShortcutWnd.Lock')
  hud('Character', 1759, 945, 36, 36, 1)
  hud('Settings', 1870, 992, 36, 36, 1)
  hud('Notice', 1822, 899, 40, 38, 10)
  for (const y of [710, 842]) hud('Chat grip', 7, y, 32, 16, 0, 'ChatWnd.chatting_sizecontrol')
  for (const y of [789, 934]) hud('Chat thumb', 13, y, 14, 7, 0, 'SCROLLBAR.SliderBarTop')
  hud('Chat tab', 30, 987, 64, 23, 0, 'ChatWnd.chatting_tab1')
  hud('Font', 13, 993, 14, 14)
  hud('Shots', 727, 817, 16, 16, 0, 'AutoShotItemWnd.header_weapon')
  for (const [x, y] of [[712, 995], [834, 71], [1241, 1007]] as const) {
    hud('Expand', x, y, 14, 14, 0, 'ShortcutWnd.shortcut_expand')
  }
  hud('Expand sideways', 1189, 995, 16, 14, 0, 'ShortcutWnd.shortcut_expandv')
  for (let i = 0; i < 5; i++) hud('Page ' + i, 727, 842 + 38 * i, 14, 14, 0, 'ShortcutWnd.Up')
  const relative = (screen: Picture, frame: Picture, x: number, y: number, u: number, v: number) =>
    region(screen, frame, Math.floor((frame.width - 900) / 2) + u - x, Math.floor((frame.height - 550) / 2) + v - y)
  const both = await scene('windows')
  const skills = relative(windows, both, 10, 168, 370, 12)
  skills('Skill thumb', 253, 253, 14, 214, .1)
  for (const y of [265, 337, 517]) skills('Skills', 35, y, 32, 32)
  const actions = relative(windows, both, 286, 163, 32, 5)
  for (const y of [226, 393, 488, 583]) actions('Actions', 302, y, 32, 32)
  const bag = relative(windows, await scene('inventory'), 1342, 490, 165, 70)
  bag('Inventory thumb', 1885, 590, 14, 101, .1)
  bag('Bag item', 1561, 559, 32, 32)
  bag('Player', 1440, 622, 20, 30)
  bag('Weight', 1757, 876, 19, 12, 1)
  const bbs = await scene('community')
  const home = relative(board, bbs, 5, -3, 50, -22)
  home('News tab', 414, 42, 70, 4, 3)
  home('BBS thumb', 778, 79, 14, 414, .1)
  home('Chapter with controls', 180, 109, 592, 192, 3)
  home('Promotion with button', 182, 450, 582, 96, 3)
  for (const x of [183, 332, 482, 630]) home('BBS tile', x, 310, 138, 102)
  // The inventory covers the lower-right of the board on screen 2.
  // Constrain the missing corner with the independent close-up on screen 3.
  for (const [name, check, x, y, w, h] of [
    ['Actions', actions, 286, 163, 316, 541], ['Skills', skills, 10, 168, 276, 527],
    ['Inventory', bag, 1342, 490, 570, 411],
    ['Board', relative(windows, bbs, 597, 34, 50, -22), 597, 34, 800, 595],
  ] as const) {
    check(name + ' left', x, y, 25, 38, 0, 'Frames.Frame_DF_Hor_Large_Left')
    check(name + ' crest', x + w / 2 - 64, y, 128, 19, 0, 'Frames.Frame_DF_Hor_Large_Center')
    check(name + ' close', x + w - 33, y + 10, 32, 32, 0, 'Frames.Frame_CloseBtn')
    const bg = 'Windows.Windows_DF_Large_Bg' + (name === 'Actions' || name === 'Board' ? '_Darker' : '')
    check(name + ' joint', x, y + 38, 18, 27, 1, bg)
    check(name + ' lower left', x, y + h - 30, 25, 30, 1, bg, 0, 98)
    const cropped = name === 'Board'
    const corner = cropped ? home : check
    // The outer four columns of InventoryWnd extend beyond the client.
    corner(name + ' lower right', (cropped ? 5 : x) + w - 28, (cropped ? -3 : y) + h - 26,
      24, 26, 0, bg, 100, 102)
  }
  console.log('Scryde: 3 captures,', checks, 'registered regions,', points, 'sampled pixels')
} finally { await browser.close() }
