import assert from 'node:assert/strict'
import test from 'node:test'
import { openUtx, type TextureSource } from 'utx-engine'
import { filename as chat } from '../src/theme/chat-profile.ts'
import { extraProfiles } from '../src/theme/extra-profile.ts'
import { forFile } from '../src/theme/index.ts'
import { openShared } from '../src/theme/package.ts'
import { themeDefaults } from '../src/theme/settings.ts'
import { gamePackage } from './fixture.ts'

const packages = { chat, community: extraProfiles.community.filename, tabs: extraProfiles.tabs.filename }
function tiles(file: keyof typeof packages): TextureSource[] {
  return forFile(file).map(({ path, format, width, height, mips }) => ({
    path, format, mips: 1 + (mips?.length ?? 0),
    image: { width, height, rgba: new Uint8Array(width * height * 4) },
  }))
}

for (const file of ['tabs', 'community', 'chat'] as const) {
  const name = packages[file]
  test(name + ': new exports can shift every texture without changing theme compatibility', () => {
    const required = tiles(file)
    const extra: TextureSource = {
      path: 'Patch.NewWidget', format: 'RGBA8',
      image: { width: 8, height: 8, rgba: new Uint8Array(8 * 8 * 4).fill(93) },
    }
    const original = openUtx(name, gamePackage(name, required))
    const updated = gamePackage(name, [extra, ...required])
    const source = openShared(file, updated)
    const first = required[0]!.path
    assert.notEqual(source.pkg.texture(first).levels[0]!.offset, original.texture(first).levels[0]!.offset)
    const output = source.build({ gauges: null, theme: { ...themeDefaults, preset: 'moon' } })
    assert.equal(output.length, updated.length)
    assert.notDeepEqual(output, updated)
    const installed = openShared(file, output)
    assert.deepEqual(installed.pkg.pixels(extra.path), source.pkg.pixels(extra.path))
    const stock = installed.build({ gauges: null, theme: themeDefaults })
    assert.equal(openShared(file, stock).skin.size, 0)
    assert.deepEqual(openUtx(name, stock).pixels(extra.path), source.pkg.pixels(extra.path))
  })
}

test('a different file size is not a reason to accept missing, reshaped or incompatible theme textures', () => {
  const [tile, ...rest] = tiles('tabs')
  assert(tile)
  const { width, height } = tile.image
  const variants: TextureSource[][] = [
    rest,
    [{ ...tile, format: 'DXT3' }, ...rest],
    [{ ...tile, mips: 2 }, ...rest],
    [{ ...tile, image: { width: width * 2, height, rgba: new Uint8Array(width * height * 8) } }, ...rest],
  ]
  for (const textures of variants) {
    const bytes = gamePackage(packages.tabs, textures)
    assert.throws(() => openShared('tabs', bytes), (e: Error) => e.message.includes(tile.path))
  }
  const valid = gamePackage(packages.tabs, [tile, ...rest])
  assert.throws(() => openShared('tabs', valid.subarray(0, valid.length >> 1)))
})
