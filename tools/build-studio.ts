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

async function bundle(entry: string, define: Record<string, string> = {}, plugins: Plugin[] = []) {
  const result = await build({
    entryPoints: ['tools/studio/' + entry], bundle: true, write: false,
    platform: 'browser', format: 'iife', charset: 'utf8', target: 'es2023', minify: true, metafile: true, define, plugins
  })
  for (const path of Object.keys(result.metafile.inputs)) {
    const skillWorker = entry === 'icon-worker.ts'
    if (/^(fixtures|src\/utx|tools\/(catalog|lab))\//.test(path) ||
      (!skillWorker && /^(src\/catalog|node_modules\/datelier)\//.test(path)) ||
      (skillWorker && path.startsWith('src/catalog/') && path !== 'src/catalog/links.ts'))
      throw Error('Unexpected dependency in cooldown studio: ' + path)
  }
  return result.outputFiles[0]!.text
}
const worker = await bundle('worker.ts', {}, [sharedStock])
for (const key of ['THEME_STOCK', 'MARKER_ART', 'HIGHLIGHT_STOCK', 'MACRO_STOCK', 'MACRO_ARMOR', 'MACRO_PROFESSIONS']) {
  if (!worker.includes(key)) throw Error('Missing shared worker texture catalog: ' + key)
}
const samples = await Promise.all(['1230', '1235', '1077', '1086', '0121', '0045', '1395'].map(async id => {
  const png = await readFile('assets/skills/skill' + id + '.png')
  return { name: 'skill_i.skill' + id, src: 'data:image/png;base64,' + png.toString('base64') }
}))
const svg = async (path: string) => 'data:image/svg+xml;base64,' + (await readFile(path)).toString('base64')
const modIcon = async (id: string) => {
  const png = await readFile('assets/mods/' + id + '.png')
  return JSON.stringify('data:image/png;base64,' + png.toString('base64'))
}
const sky = await readFile('assets/theme/backdrops/sky.webp')
const floor = await readFile('assets/marker/floor.webp')
const skillWorker = await bundle('icon-worker.ts')
const catalogue = await readFile('assets/skills/catalogue.bin')
const gradeBadges = await Promise.all(badgeGrades.map(async grade => {
  const png = await readFile('assets/macros/grades/' + grade + '.png')
  if (png.readUInt32BE(16) !== 16 || png.readUInt32BE(20) !== 16) throw Error('Invalid item grade icon: ' + grade)
  return [grade, 'data:image/png;base64,' + png.toString('base64')]
}))
const main = await bundle('main.ts', {
  ARMOR_GRADE_ICONS: JSON.stringify(Object.fromEntries(gradeBadges)),
  CLASS_PORTRAITS: JSON.stringify(await classPortraits()),
  ICON_DEPLOY_WORKER: JSON.stringify(skillWorker),
  ICON_CATALOGUE: JSON.stringify(catalogue.toString('base64')),
  STUDIO_WORKER: JSON.stringify(worker),
  THEME_SKY: JSON.stringify('data:image/webp;base64,' + sky.toString('base64')),
  MARKER_FLOOR: JSON.stringify('data:image/webp;base64,' + floor.toString('base64')),
  SKILL_SAMPLES: JSON.stringify(samples),
  COOLDOWN_ICON: await modIcon('cooldown'),
  TARGETS_ICON: await modIcon('targets'),
  THEME_ICON: await modIcon('theme'),
  BARS_ICON: await modIcon('bars'),
  MARKER_ICON: await modIcon('marker'),
  HIGHLIGHTS_ICON: await modIcon('highlights'),
  SKILL_ICONS_ICON: await modIcon('skill-icons'),
  TRIGGERS_ICON: await modIcon('triggers'),
  MACROS_ICON: await modIcon('macros'),
})
const style = (await Promise.all(['style', 'game-pixels', 'targets', 'bars', 'theme', 'marker', 'highlights','skill-icons','icon-tree','icon-designer','icon-batch','macros','triggers','trigger-hud'].map(name =>
  readFile('tools/studio/' + name + '.css', 'utf8')))).join('\n')
const template = await readFile('tools/studio/index.html', 'utf8')
const logo = await svg('assets/mooncat.svg')
const notices = await Promise.all(['fast-png/LICENSE', 'fflate/LICENSE', 'iobuffer/LICENSE','datelier/THIRD-PARTY-NOTICES.md']
  .map(async name => name + '\n' + await readFile('node_modules/' + name, 'utf8')))
const html = template.replace('<!--style-->', () => `<style>${style}</style>`)
  .replaceAll('@@LOGO@@', logo)
  .replace('<!--script-->', () => `<script>${main.replaceAll(/<\/script/gi, '<\\/script')}</script>`)
  + '\n<!--\n' + notices.join('\n').replaceAll('--', '—') + '\n-->\n'
await mkdir('dist', { recursive: true })
await writeFile('dist/ProAtHome.html', html)
console.log('dist/ProAtHome.html · ' + Math.round(Buffer.byteLength(html) / 1024) + ' KiB')
