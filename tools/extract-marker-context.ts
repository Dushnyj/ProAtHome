// Offline preview art only. These auxiliary particles are not part of
// the four editable marker textures or the package writer's manifest.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { zlibSync } from 'fflate'
import { openUtx } from 'utx-engine'
import { filename, originalHash } from '../src/marker/profile.ts'

const source = readFileSync('fixtures/local/Scryde/SysTextures/' + filename)
if (createHash('sha256').update(source).digest('hex') !== originalHash) throw Error('Unexpected game effects package')
const pkg = openUtx(filename, source)

function atlas(path: string, width: number, height: number) {
  const texture = pkg.texture(path)
  if (texture.format !== 'DXT1' || texture.width !== width || texture.height !== height) {
    throw Error('Unexpected particle atlas: ' + path)
  }
  const { rgba } = pkg.pixels(path)
  // Keep the black background intact: it contributes nothing in additive mode.
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) throw Error('Unexpected transparency: ' + path)
  return { width, height, rgba }
}

// UE sprite subdivisions are zero-based, left to right then top to bottom.
function frame(image: ReturnType<typeof atlas>, side: number, index = 0) {
  const columns = image.width / side
  if (image.width % side || image.height % side || index < 0 || index >= columns * (image.height / side)) {
    throw Error('Invalid marker atlas subdivision')
  }
  const x = (index % columns) * side, y = Math.floor(index / columns) * side
  const bytes = new Uint8Array(side * side * 4)
  for (let row = 0; row < side; row++) {
    const start = ((y + row) * image.width + x) * 4
    bytes.set(image.rgba.subarray(start, start + side * 4), row * side * 4)
  }
  return { width: side, height: side, pixels: Buffer.from(zlibSync(bytes, { level: 9 })).toString('base64') }
}

const glow = atlas('Particles.fx_m_t0143', 128, 256)
const context = {
  crystal: frame(atlas('etc.fx_m_t0154', 256, 256), 256),
  spot: frame(atlas('Particles.fx_m_t0137', 256, 256), 64),
  base: frame(glow, 128, 1),
  halo: frame(glow, 128),
  spark: frame(atlas('Particles.fx_m_t0085', 128, 128), 64),
}
mkdirSync('assets/marker', { recursive: true })
writeFileSync('assets/marker/context.json', JSON.stringify(context) + '\n')
