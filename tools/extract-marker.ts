// Offline developer step. The app ships only four native BC1 mip chains,
// never the 102 MiB package or an image of another user's applied mod.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { zlibSync } from 'fflate'
import { openUtx } from 'utx-engine'
import { readLevel } from 'utx-engine/native'
import { filename, originalHash, manifest } from '../src/marker/profile.ts'

const source = readFileSync('fixtures/local/Scryde/SysTextures/' + filename)
if (createHash('sha256').update(source).digest('hex') !== originalHash) throw Error('Unexpected game effects package')
const pkg = openUtx(filename, source)
const spans = manifest(pkg)
const levels = spans.map(({ path, level, offset, length }) => {
  const rgba = pkg.pixels(path, level).rgba
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) throw Error('Non-additive layer: ' + path)
  return readLevel(filename, source, offset, length)
})
const native = Buffer.concat(levels)
mkdirSync('assets/marker', { recursive: true })
writeFileSync('assets/marker/standard.json', JSON.stringify({
  size: native.length, offsets: spans.map(l => l.offset), pixels: Buffer.from(zlibSync(native, { level: 9 })).toString('base64'),
}) + '\n')
