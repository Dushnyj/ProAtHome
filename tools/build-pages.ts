import { createHash } from 'node:crypto'
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises'
import { basename, relative, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { build, type Metafile } from 'esbuild'
import { decode, encode } from 'fast-png'
import { resize } from 'utx-engine/transfer'
import { editorPacks, type EditorManifest } from '../src/studio/editor-assets.ts'
import type { Mod } from '../src/studio/mods.ts'
import { previewPacks } from '../src/theme/reference-layout.ts'
import { themePacks } from './theme-packs.ts'
import { skillArtPlugin } from './skill-art.ts'
import { markerAssets } from './marker-assets.ts'
import type { WorkerName } from '../src/studio/worker-factory.ts'

const workers: Record<WorkerName, string> = {
  utx: 'src/studio/worker.ts',
  'icon-catalogue': 'src/studio/web/icon-catalogue.ts',
  'icon-deploy': 'src/studio/web/icon-deploy.ts',
  'system-messages': 'src/studio/web/system-messages.ts',
}
const outdir = resolve('dist/site')
const url = (file: string) => './' + relative(outdir, file).replaceAll('\\', '/')

// Preload the static closure in parallel, never an editor or worker entry.
function startupFiles(meta: Metafile, main: string) {
  const files = new Set<string>()
  function visit(path: string) {
    if (files.has(path)) return
    files.add(path)
    const file = meta.outputs[path]!
    for (const input of Object.keys(file.inputs)) {
      // Talent card IDs and their texture paths are used to validate saved sets.
      if (input === 'assets/skills/talents.json') continue
      if (/^(node_modules\/datelier\/|assets\/|src\/studio\/portable-workers\.ts)/.test(input))
        throw Error('Unexpected dependency on the homepage: ' + input)
    }
    for (const dep of file.imports) if (dep.kind === 'import-statement') visit(dep.path)
  }
  visit(main)
  return [...files]
}

// Use the bundler graph rather than hard-coding chunk filenames. An editor
// only needs its static imports and its initial preview, never all subviews.
function editorManifest(meta: Metafile, startup: string[], entry: (src: string) => string,
  assets: Map<string, Uint8Array>): EditorManifest {
  const sources: Record<Mod, string> = {
    cooldown: 'preview', targets: 'targets', bars: 'bars', theme: 'theme', marker: 'marker',
    highlights: 'highlights', skillIcons: 'skill-icons', triggers: 'triggers', macros: 'macros',
    systemMessages: 'system-messages',
  }
  const initial = new Set(startup)
  const files: EditorManifest['files'] = []
  const index = new Map<string, number>()
  const editors = {} as EditorManifest['editors']
  for (const mod of Object.keys(sources) as Mod[]) {
    const ids = new Set<number>()
    function visit(file: string) {
      if (initial.has(file)) return
      let id = index.get(file)
      if (id === undefined) {
        id = files.push([url(file), gzipSync(assets.get(basename(file))!).length]) - 1
        index.set(file, id)
      }
      if (ids.has(id)) return
      ids.add(id)
      for (const dep of meta.outputs[file]!.imports) if (dep.kind === 'import-statement') visit(dep.path)
    }
    visit(entry('src/studio/' + sources[mod] + '.ts'))
    const scope = editorPacks[mod]
    if (scope) {
      visit(entry('src/theme/references.ts'))
      for (const pack of previewPacks[scope]) visit(entry('theme-pack:' + pack))
    }
    editors[mod] = [...ids]
  }
  return { files, editors }
}

export async function buildPages(template: string, define: Record<string, string>, covers: [string, Buffer][]) {
  const assets = new Map<string, Uint8Array>()
  const primary: string[] = []
  const images = covers.map(([mod, png]) => {
    const { width, height, channels, depth, data } = decode(png)
    if (width !== 192 || height !== width || channels !== 4 || depth !== 8)
      throw Error('Unexpected mod cover format: ' + mod)
    const source = { width, height, rgba: new Uint8Array(data) }
    const thumbnail = (size: number) => {
      const image = resize(source, size, size, 'stretch', true)
      if (!('rgba' in image)) throw Error('Expected RGBA cover: ' + mod)
      return encode({ width: size, height: size, channels: 4, data: image.rgba })
    }
    const variant = (size: number) => {
      const bytes = size === width ? png : thumbnail(size)
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16)
      const name = mod + '-' + hash + '.png'
      assets.set(name, bytes)
      if (size === 52) primary.push(name)
      return './assets/' + name
    }
    return [mod, { src: variant(52), srcset: variant(104) + ' 2x, ' + variant(192) + ' 3x' }]
  })
  const result = await build({
    entryPoints: { main: 'src/studio/main.ts', ...workers }, outdir,
    entryNames: 'assets/[name]-[hash]', chunkNames: 'assets/chunk-[hash]',
    plugins: [themePacks, markerAssets, skillArtPlugin()],
    bundle: true, splitting: true, format: 'esm', platform: 'browser', target: 'es2023',
    write: false, charset: 'utf8', metafile: true, minify: true,
    define: { ...define, MOD_COVERS: JSON.stringify(Object.fromEntries(images)) },
  })
  for (const file of result.outputFiles) assets.set(basename(file.path), file.contents)
  const entry = (source: string) => {
    const file = Object.entries(result.metafile.outputs).find(([, info]) => info.entryPoint === source)
    if (!file) throw Error('Missing browser entry: ' + source)
    return file[0]
  }
  const main = entry('src/studio/main.ts')
  const startup = startupFiles(result.metafile, main)
  const links = startup.map(file => '<link rel="modulepreload" href="' + url(file) + '">')
  const attrs = Object.entries(workers).map(([name, src]) => 'data-' + name + '="' + url(entry(src)) + '"')
  const manifest = editorManifest(result.metafile, startup, entry, assets)
  attrs.push('data-editors="' + JSON.stringify(manifest).replaceAll('"', '&quot;') + '"')
  const html = template
    .replace('@@CSP@@', "script-src 'self'; worker-src 'self'; img-src 'self' data:")
    .replace('<!--preload-->', () => links.join('\n  '))
    .replace('<!--script-->', () => '<script id="studio" type="module" src="' + url(main) + '" ' + attrs.join(' ') + '></script>')
  const bytes = gzipSync(html).length +
    startup.reduce((n, file) => n + gzipSync(assets.get(basename(file))!).length, 0) +
    primary.reduce((n, file) => n + assets.get(file)!.length, 0)
  if (bytes > 500 * 1024) throw Error('Homepage exceeds 500 KiB transfer budget: ' + bytes)

  const dir = resolve(outdir, 'assets')
  await mkdir(dir, { recursive: true })
  await Promise.all([...assets].map(([name, data]) => writeFile(resolve(dir, name), data)))
  await writeFile(resolve(outdir, 'index.html'), html)
  // Remove only obsolete generated files, after the new index has been written.
  for (const name of await readdir(dir)) {
    if (!assets.has(name) && /^[a-zA-Z-]+-(?:[A-Z0-9]{8}\.js|[a-f0-9]{16}\.png)$/.test(name))
      await unlink(resolve(dir, name))
  }
  console.log('dist/site/index.html · home ' + Math.round(bytes / 1024) + ' KiB (gzip, 1×)')
}
