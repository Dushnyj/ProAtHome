import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { markerAssets } from '../tools/marker-assets.ts'
import { markerDraftSide, markerSide } from '../src/marker/profile.ts'
import { markerDefaults, markerPresets } from '../src/marker/settings.ts'
import { mask } from '../src/marker/masks.ts'
import { paintMarker } from '../src/marker/render.ts'

test('Pages marker masks load per preset and preserve every draft and native pixel', async t => {
  await mkdir('test-results', { recursive: true })
  const outdir = await mkdtemp('test-results/marker-assets-')
  t.after(async () => {
    for (const name of await readdir(outdir)) await unlink(join(outdir, name))
    await rmdir(outdir)
  })
  const { metafile } = await build({
    entryPoints: ['src/marker/masks.ts', 'src/marker/render.ts'], outdir, bundle: true, minify: true,
    splitting: true, format: 'esm', target: 'es2023', metafile: true, plugins: [markerAssets],
  })
  const presets = markerPresets.filter(p => p !== 'standard')
  const entries = Object.values(metafile.outputs)
  const originals = entries.filter(row => row.entryPoint?.startsWith('marker-mask:'))
  assert.deepEqual(originals.map(row => row.entryPoint).sort(), presets.map(p => 'marker-mask:' + p).sort())
  const initial = entries.filter(row => !originals.includes(row)).reduce((n, row) => n + row.bytes, 0)
  assert(initial < 350 * 1024, 'Native artwork leaked into the preview bundle: ' + initial)
  const web: typeof import('../src/marker/masks.ts') = await import(pathToFileURL(join(outdir, 'masks.js')).href)
  const render: typeof import('../src/marker/render.ts') = await import(pathToFileURL(join(outdir, 'render.js')).href)
  await web.prepareMarker(null)
  await web.prepareMarker(markerDefaults)
  for (const preset of presets) {
    const settings = { ...markerDefaults, preset, size: 87, brightness: 117 }
    assert.throws(() => web.mask(preset, 'ring', markerSide('ring')), /not ready/)
    for (const part of ['ring', 'arrows'] as const) {
      assert.deepEqual(web.mask(preset, part, markerDraftSide), mask(preset, part, markerDraftSide))
      const blank = new Uint8Array(markerDraftSide ** 2 * 4)
      assert.deepEqual(render.paintMarker(part, settings, markerDraftSide, blank),
        paintMarker(part, settings, markerDraftSide, blank))
    }
    await web.prepareMarker(settings)
    for (const part of ['ring', 'arrows'] as const) {
      const side = markerSide(part)
      const blank = new Uint8Array(side ** 2 * 4)
      assert.deepEqual(web.mask(preset, part, side), mask(preset, part, side))
      assert.deepEqual(render.paintMarker(part, settings, side, blank), paintMarker(part, settings, side, blank))
    }
  }
})
