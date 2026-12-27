// Standalone, offline probe. No client path, studio imports or deployment API.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { openUtx, type Pixels, type UtxPackage } from 'utx-engine'
import { originalHash as skillHash } from '../src/cooldown/profile.ts'
import { originalHash as patchHash } from '../src/bars/vitality-render.ts'

const inputs = {
  'L2_SkillTime.utx': { folder: 'Scryde', hash: skillHash, series: [
    { prefix: 'ToggleEffect.ToggleEffect', digits: 3, count: 13, side: 32, color: 'red', marks: 1 },
    { prefix: 'ToggleEffect.ToggleEffectG', digits: 3, count: 13, side: 32, color: 'green', marks: 2 },
  ] },
  'patch.utx': { folder: 'Scryde-stock', hash: patchHash, series: [
    { prefix: 'AutoShotItemWnd.ShotToggleEffect_', digits: 2, count: 13, side: 26, color: 'violet', marks: 3 },
    { prefix: 'AutoShotItemWnd.shotactivate_', digits: 2, count: 10, side: 64, color: 'yellow', marks: 0 },
  ] },
} as const
type FileName = keyof typeof inputs
type Series = typeof inputs[FileName]['series'][number]
const inks = { red: [255, 24, 24], green: [20, 255, 64], violet: [190, 38, 255], yellow: [255, 235, 0] } as const
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

function targets(file: FileName, source: Uint8Array) {
  assert.equal(sha(source), inputs[file].hash, file + ': unexpected source SHA-256')
  const pkg = openUtx(file, source)
  const frames = []
  for (const series of inputs[file].series) {
    for (let frame = 1; frame <= series.count; frame++) {
      const path = series.prefix + String(frame).padStart(series.digits, '0')
      const tex = pkg.texture(path)
      const width = series.side === 64 ? 64 : 32
      assert(tex.editable && tex.width === width && tex.height === width && tex.levels.length === 1 &&
        tex.format === (series.side === 26 ? 'DXT3' : 'RGBA8'), path)
      const blank = series.color === 'yellow' && (frame === 1 || frame === 10)
      frames.push({ series, path, blank, ...tex.levels[0]! })
    }
  }
  return { pkg, frames: frames.sort((a, b) => a.offset - b.offset) }
}

// Short inward bars encode the channel even when the game tints the slot.
// Retain the moving highlight at low opacity and keep the counter readable.
function tint(image: Pixels, series: Series): Pixels {
  const { width, height, rgba } = image
  const out = rgba.slice()
  const { side, marks, color } = series
  const ink = inks[color]
  let peak = 0
  for (let i = 3; i < rgba.length; i += 4) peak = Math.max(peak, rgba[i]!)
  assert(peak > 0)
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const i = 4 * (y * width + x)
    const u = Math.min(x, side - 1 - x), v = Math.min(y, side - 1 - y)
    let alpha = rgba[i + 3]!
    if (color === 'yellow') {
      // The stock flash is already pale yellow. Add four saturated corner
      // brackets OUTSIDE the slot, following the original intensity envelope.
      const d = Math.min(u, v)
      const bracket = d >= 7 && d <= 9 && Math.max(u, v) < 17
      alpha = bracket ? Math.min(255, Math.round(peak * 1.65)) : Math.round(alpha * .75)
    } else {
      const local = x - (side / 2 - (marks * 5 - 2) / 2)
      const tab = y < 6 && local >= 0 && local < marks * 5 - 2 && local % 5 < 3
      alpha = Math.min(u, v) < 2 || tab ? 255 : Math.min(128, Math.round(alpha * .7))
    }
    if (!alpha && !rgba[i + 3]) continue
    out.set(ink, i)
    out[i + 3] = alpha
  }
  return { width, height, rgba: out }
}

function edit(pkg: UtxPackage, path: string, series: Series) {
  return { path, image: tint(pkg.pixels(path), series) }
}

export function buildProbe(file: FileName, source: Uint8Array) {
  const { pkg, frames } = targets(file, source)
  const edits = frames.filter(f => !f.blank).map(f => edit(pkg, f.path, f.series))
  return pkg.build(edits).bytes
}

export function verifyProbe(file: FileName, source: Uint8Array, output: Uint8Array) {
  const { pkg, frames } = targets(file, source)
  assert.equal(output.length, source.length, file)
  const reopened = openUtx(file, output)
  assert.deepEqual(reopened.textures, pkg.textures, file + ': changed directory')
  let end = 0
  function untouched(until: number) {
    assert(end <= until && until <= source.length)
    assert.equal(Buffer.compare(source.subarray(end, until), output.subarray(end, until)), 0,
      file + ': unexpected change outside the probe')
  }
  const checked = frames.map(({ series, path, offset, length, blank }) => {
    untouched(offset)
    end = offset + length
    let changedBytes = 0
    for (let i = offset; i < end; i++) if (source[i] !== output[i]) changedBytes++
    assert.equal(changedBytes === 0, blank, path)
    const expected = blank ? pkg.pixels(path) : pkg.preview(edit(pkg, path, series))
    const { width, rgba } = reopened.pixels(path)
    assert.deepEqual(rgba, expected.rgba, path + ': SDK readback')
    let visible = 0
    for (let i = 0; i < rgba.length; i += 4) {
      if (!rgba[i + 3]) continue
      const x = i / 4 % width, y = Math.floor(i / 4 / width)
      assert(x < series.side && y < series.side, path + ': padding')
      visible++
    }
    assert.equal(visible === 0, blank, path)
    return { path, color: series.color, offset, length, changedBytes, visible }
  })
  untouched(source.length)
  return { file, size: source.length, stockSHA256: inputs[file].hash, testSHA256: sha(output), frames: checked }
}

async function main() {
  const project = resolve(import.meta.dirname, '..')
  const dest = join(project, 'exports', 'toggle-diagnostics')
  const reports = []
  // Never overwrite an existing export. A second run verifies the same files.
  async function save(path: string, data: Uint8Array) {
    try { await writeFile(path, data, { flag: 'wx' }) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    assert.equal(await realpath(path), path)
    const bytes = await readFile(path)
    assert.equal(Buffer.compare(data, bytes), 0, 'Different file, not overwritten: ' + path)
    return bytes
  }
  for (const dir of ['exports', 'exports/toggle-diagnostics', ...['Test', 'Stock'].flatMap(d =>
    ['exports/toggle-diagnostics/' + d, 'exports/toggle-diagnostics/' + d + '/SysTextures'])]) {
    const path = resolve(project, dir)
    await mkdir(path, { recursive: true })
    assert.equal(await realpath(path), path)
  }
  for (const file of Object.keys(inputs) as FileName[]) {
    const input = join(project, 'fixtures', 'local', inputs[file].folder, 'SysTextures', file)
    assert.equal(await realpath(input), input)
    const source = await readFile(input)
    const output = buildProbe(file, source)
    const stock = await save(join(dest, 'Stock', 'SysTextures', file), source)
    const test = await save(join(dest, 'Test', 'SysTextures', file), output)
    const report = verifyProbe(file, stock, test)
    assert.equal(sha(await readFile(input)), report.stockSHA256, input)
    reports.push(report)
    console.log(file, report.frames.length, 'checked,', report.frames.filter(f => f.changedBytes).length, 'changed')
  }
  await save(join(dest, 'README.txt'), await readFile(join(project, 'docs', 'toggle-diagnostics.md')))
  await save(join(dest, 'audit.json'), Buffer.from(JSON.stringify(reports, null, 2) + '\n'))
  console.log(dest)
}

if (import.meta.main) await main()
