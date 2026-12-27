// Standalone maintenance task. Store unpacked native mip payloads, not entire
// client packages or RGBA substitutes for the original DXT3 blocks.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { zlibSync } from 'fflate'
import { openUtx } from 'utx-engine'
import { readLevel } from 'utx-engine/native'
import { filename as skillFile, originalHash as skillHash } from '../src/cooldown/profile.ts'
import { filename as patchFile, originalHash as patchHash } from '../src/bars/vitality-render.ts'
import { trackFrames } from '../src/highlight/profile.ts'

const project = resolve(import.meta.dirname, '..')
const samples: Record<string, string> = {}
for (const [file, folder, hash, tracks] of [
  [skillFile, 'Scryde', skillHash, ['silver', 'gold']],
  [patchFile, 'Scryde-stock', patchHash, ['shot', 'flash']],
] as const) {
  const path = resolve(project, 'fixtures/local', folder, 'SysTextures', file)
  assert.equal(realpathSync(path), path)
  const bytes = readFileSync(path)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, file)
  const pkg = openUtx(file, bytes)
  for (const track of tracks) {
    const frames = trackFrames(pkg, track)
    assert(frames, 'Invalid native track: ' + track)
    const raw = Buffer.concat(frames.map(t => {
      const { offset, length } = t.levels[0]!
      return readLevel(file, bytes, offset, length)
    }))
    samples[track] = Buffer.from(zlibSync(raw, { level: 9 })).toString('base64')
  }
}
const dir = resolve(project, 'assets/highlight')
mkdirSync(dir, { recursive: true })
writeFileSync(resolve(dir, 'stock.json'), JSON.stringify({ skillHash, patchHash, ...samples }) + '\n')
