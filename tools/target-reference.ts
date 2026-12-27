// Maintenance only: pin the three native levels and their decoded samples,
// never offsets or a full client package. No game files are needed to build.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { zlibSync } from 'fflate'
import { openUtx } from 'utx-engine'
import { filename, fileSize, manifest, originalHash } from '../src/targets/profile.ts'
import { states } from '../src/targets/settings.ts'

const source = await readFile('fixtures/local/Scryde-stock/SysTextures/' + filename)
if (source.length !== fileSize || createHash('sha256').update(source).digest('hex') !== originalHash)
  throw Error('Эталон можно получить только из проверенной исходной копии L2UI.utx.')
const pkg = openUtx(filename, source)
const frames = manifest(pkg)
const pack = (data: Uint8Array) => Buffer.from(zlibSync(data, { level: 9 })).toString('base64')
const icons = Object.fromEntries(frames.map((t, i) => {
  const image = pkg.pixels(t.path).rgba
  const active = []
  for (let p = 0; p < 32 * 32; p++) {
    if (image[4 * p + 3]) active.push(p)
  }
  for (const axis of [active.map(p => p % 32), active.map(p => p >> 5)]) {
    if (Math.min(...axis) !== 1 || Math.max(...axis) !== 16)
      throw Error('Unexpected indicator footprint in L2UI.utx')
  }
  const { offset, length } = t.levels[0]!
  const level = source.subarray(offset, offset + length)
  return [states[i]!, { path: t.path, level: pack(level), pixels: pack(image) }]
}))
const profile = { source: originalHash, container: pkg.container, icons }
await mkdir('assets/targets', { recursive: true })
await writeFile('assets/targets/standard.json', JSON.stringify(profile, null, 2) + '\n')
console.log('Reference: ' + frames.map(t => t.path).join(', ') + ' / ' + pkg.container)
