// Local developer export only. Source files are pinned fixture copies.
// No editor, no network requests and no writes to the game or its packages.
import assert from 'node:assert/strict'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { decode, decodeApng } from 'fast-png'
import { encodeAnimation } from './highlight/apng.ts'
import { encodeGif } from './highlight/gif.ts'
import { illustrations, prepareSheets } from './highlight/samples.ts'
import { renderSheet } from './highlight/sheet.ts'

const project = resolve(import.meta.dirname, '..')
const dir = join(project, 'exports', 'highlight-proofs')
for (const path of [join(project, 'exports'), dir]) {
  await mkdir(path, { recursive: true })
  assert.equal(await realpath(path), path)
}

async function animate(name: string, rate: number, pictures: string[], flash: boolean) {
  // Start on a representative pose for viewers that only show a poster.
  // This is a cyclic permutation, never interpolation or a missing phase.
  const poster = flash ? 4 : 5
  const frames = pictures.map((bytes, i) => ({
    png: Buffer.from(bytes, 'base64'), ticks: flash && i === 9 ? 9 : 1,
  }))
  const sequence = [...frames.slice(poster), ...frames.slice(0, poster)]
  const path = join(dir, name + '.png')
  await writeFile(path, encodeAnimation(sequence, rate))
  const png = await readFile(path)
  const result = decodeApng(png, { checkCrc: true })
  assert.equal(result.numberOfPlays, 0)
  assert.equal(result.frames.length, sequence.length)
  for (const [i, frame] of result.frames.entries()) {
    const expected = sequence[i]!
    assert.equal(frame.delayNumber, expected.ticks)
    assert.equal(frame.delayDenominator, rate)
    assert.deepEqual(frame.data, decode(expected.png).data, name + ' frame ' + i)
  }
  if (name.startsWith('mini-')) await writeFile(join(dir, name + '.gif'), encodeGif(png))
  console.log(name, result.width + '×' + result.height, result.frames.length + ' frames @ ' + rate + ' fps')
}

const { pages, report } = prepareSheets()
const art = illustrations()
const browser = await chromium.launch({ channel: process.env.PAH_BROWSER ?? (process.platform === 'win32' ? 'msedge' : 'chromium') })
try {
  const page = await browser.newPage({ offline: true })
  for (const sheet of pages) {
    const pictures = await page.evaluate(renderSheet, { sheet, art })
    await animate(sheet.id, sheet.fps, pictures.map(frame => frame.full), sheet.id === 'flash')
    await animate('mini-' + sheet.id, sheet.fps, pictures.map(frame => frame.mini), sheet.id === 'flash')
  }
} finally { await browser.close() }
await writeFile(join(dir, 'audit.json'), JSON.stringify(report, null, 2) + '\n')
console.log(Object.values(report).reduce((n, s) => n + s.frames, 0), 'frames verified after UTX readback')
console.log(dir)
