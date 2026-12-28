import { resolve } from 'node:path'
import { mods } from '../src/studio/mods.ts'
import { buildPages } from './build-pages.ts'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { build, type Plugin } from 'esbuild'
import { classPortraits } from './class-portraits.ts'
import { badgeGrades } from '../src/macro-icons/armor.ts'

// The editor and the worker share the same stock tables and baked masks.
// Ship each once; the worker receives references as parts of its Blob.
const sharedStock: Plugin = {
  name: 'theme-worker-reference',
  setup(builder) {
    builder.onLoad({ filter: /[\\/]src[\\/]theme[\\/]stock\.json$/ }, () =>
      ({ contents: 'export default THEME_STOCK', loader: 'js' }))
    builder.onLoad({ filter: /[\\/]src[\\/]theme[\\/]layers\.json$/ }, () =>
      ({ contents: 'export default THEME_LAYERS', loader: 'js' }))
    builder.onLoad({ filter: /[\\/]assets[\\/]marker[\\/]artwork\.json$/ }, () =>
      ({ contents: 'export default MARKER_ART', loader: 'js' }))
    builder.onLoad({ filter: /[\\/]assets[\\/]highlight[\\/]stock\.json$/ }, () =>
      ({ contents: 'export default HIGHLIGHT_STOCK', loader: 'js' }))
    builder.onLoad({ filter: /[\\/]src[\\/]macro-icons[\\/]stock\.json$/ }, () =>
      ({ contents: 'export default MACRO_STOCK', loader: 'js' }))
    builder.onLoad({ filter: /[\\/]assets[\\/]macros[\\/]armor\.json$/ }, () =>
      ({ contents: 'export default MACRO_ARMOR', loader: 'js' }))
    builder.onLoad({ filter: /[\\/]assets[\\/]macros[\\/]professions\.json$/ }, () =>
      ({ contents: 'export default MACRO_PROFESSIONS', loader: 'js' }))
  },
}

const portable: Plugin = {
  name: 'standalone-workers',
  setup(builder) {
    builder.onResolve({ filter: /[\\/]worker-factory\.ts$/ }, () => ({ path: resolve('src/studio/portable-workers.ts') }))
  },
}

async function bundle(entry: string, define: Record<string, string> = {}, plugins: Plugin[] = []) {
  const result = await build({
    entryPoints: ['src/studio/' + entry], bundle: true, write: false,
    platform: 'browser', format: 'iife', charset: 'utf8', target: 'es2023', minify: true, metafile: true, define, plugins
  })
  for (const path of Object.keys(result.metafile.inputs)) {
    // Only the skill worker parses DAT files. Ship no Node tools or test data.
    if (/^(tools|tests|fixtures)\//.test(path) ||
        (entry !== 'icon-worker.ts' && path.startsWith('node_modules/datelier/')))
      throw Error('Unexpected dependency in ' + entry + ': ' + path)
  }
  return result.outputFiles[0]!.text
}
const worker = await bundle('worker.ts', {}, [sharedStock])
for (const key of ['THEME_STOCK', 'THEME_LAYERS', 'MARKER_ART', 'HIGHLIGHT_STOCK', 'MACRO_STOCK', 'MACRO_ARMOR', 'MACRO_PROFESSIONS']) {
  if (!worker.includes(key)) throw Error('Missing shared worker texture catalog: ' + key)
}
const samples = await Promise.all(['1230', '1235', '1077', '1086', '0121', '0045', '1395'].map(async id => {
  const png = await readFile('assets/skills/skill' + id + '.png')
  return { name: 'skill_i.skill' + id, src: 'data:image/png;base64,' + png.toString('base64') }
}))
const svg = async (path: string) => 'data:image/svg+xml;base64,' + (await readFile(path)).toString('base64')
const covers = await Promise.all(mods.map(async (mod): Promise<[string, Buffer]> => {
  const slug = mod.replace(/[A-Z]/g, c => '-' + c.toLowerCase())
  return [mod, await readFile('assets/mods/' + slug + '.png')]
}))
const sky = await readFile('assets/theme/backdrops/sky.webp')
const floor = await readFile('assets/marker/floor.webp')
const catalogue = await readFile('assets/skills/catalogue.bin')
const gradeBadges = await Promise.all(badgeGrades.map(async grade => {
  const png = await readFile('assets/macros/grades/' + grade + '.png')
  if (png.readUInt32BE(16) !== 16 || png.readUInt32BE(20) !== 16) throw Error('Invalid item grade icon: ' + grade)
  return [grade, 'data:image/png;base64,' + png.toString('base64')]
}))
const art = {
  ARMOR_GRADE_ICONS: JSON.stringify(Object.fromEntries(gradeBadges)),
  // Object defines share a global chunk in esbuild. Keep portraits as a string
  // literal in the class tree module, not alongside the home page covers.
  CLASS_PORTRAITS_JSON: JSON.stringify(JSON.stringify(await classPortraits())),
  THEME_SKY: JSON.stringify('data:image/webp;base64,' + sky.toString('base64')),
  MARKER_FLOOR: JSON.stringify('data:image/webp;base64,' + floor.toString('base64')),
  SKILL_SAMPLES: JSON.stringify(samples),
}
const ICON_CATALOGUE = JSON.stringify(catalogue.toString('base64'))
const skillWorker = await bundle('icon-worker.ts', { ICON_CATALOGUE })
const main = await bundle('main.ts', {
  ...art,
  ICON_DEPLOY_WORKER: JSON.stringify(skillWorker),
  STUDIO_WORKER: JSON.stringify(worker),
  MOD_COVERS: JSON.stringify(Object.fromEntries(covers.map(([mod, png]) =>
    [mod, { src: 'data:image/png;base64,' + png.toString('base64') }]))),
}, [portable])
const style = (await Promise.all(['style', 'game-pixels', 'targets', 'bars', 'theme', 'marker', 'highlights','skill-icons','icon-tree','icon-designer','icon-batch','macros','triggers','trigger-hud','system-messages'].map(name =>
  readFile('src/studio/' + name + '.css', 'utf8')))).join('\n')
const template = await readFile('src/studio/index.html', 'utf8')
const logo = await svg('assets/mooncat.svg')
const notices = await Promise.all(['fast-png/LICENSE', 'fflate/LICENSE', 'iobuffer/LICENSE','datelier/THIRD-PARTY-NOTICES.md']
  .map(async name => name + '\n' + await readFile('node_modules/' + name, 'utf8')))
const shell = template.replace('<!--style-->', () => `<style>${style}</style>`)
  .replaceAll('@@LOGO@@', logo)
  + '\n<!--\n' + notices.join('\n').replaceAll('--', '—') + '\n-->\n'
const html = shell
  .replace('@@CSP@@', "script-src 'unsafe-inline'; worker-src blob:; img-src data:")
  .replace('<!--preload-->', '')
  .replace('<!--script-->', () => `<script>${main.replaceAll(/<\/script/gi, '<\\/script')}</script>`)
await mkdir('dist', { recursive: true })
await writeFile('dist/ProAtHome.html', html)
console.log('dist/ProAtHome.html · ' + Math.round(Buffer.byteLength(html) / 1024) + ' KiB')

await buildPages(shell, { ...art, ICON_CATALOGUE }, covers)
