// Maintenance only. No dependency on a client at build or run time.
import { createHash } from 'node:crypto'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { zlibSync } from 'fflate'
import { openUtx } from 'utx-engine'
import { filename, manifest, originalHash, steps } from '../src/cooldown/profile.ts'

const source = await readFile('fixtures/local/Scryde/SysTextures/' + filename)
if (createHash('sha256').update(source).digest('hex') !== originalHash)
  throw Error('Эталон можно получить только из проверенной исходной копии L2_SkillTime.utx.')
const pkg = openUtx(filename, source)
const frames = manifest(pkg)
const pack = (values: Uint8Array[]) =>
  Buffer.from(zlibSync(Buffer.concat(values), { level: 9 })).toString('base64')

// In texture-name order, never package offsets. Keep native levels for lossless stock
// replacement and decoded samples for the browser without an open UTX.
const pixels = frames.map(t => pkg.pixels(t.path).rgba)
for (const frame of pixels.slice(0, steps)) {
  for (let i = 0; i < frame.length; i += 4) {
    if (frame[i] || frame[i + 1] || frame[i + 2] || (frame[i + 3] !== 0 && frame[i + 3] !== 187))
      throw Error('Unexpected reference sector')
  }
}
const profile = {
  source: originalHash, container: pkg.container,
  levels: pack(frames.map(t => {
    const { offset, length } = t.levels[0]!
    return source.subarray(offset, offset + length)
  })),
  pixels: pack(pixels),
}
await mkdir('assets/cooldown', { recursive: true })
await writeFile('assets/cooldown/standard.json', JSON.stringify(profile, null, 2) + '\n')
console.log('Reference: ' + frames.length + ' cooldown frames, ' + pkg.container)
