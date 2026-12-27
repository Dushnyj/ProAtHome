import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'

async function bundle(entry: string, define: Record<string, string> = {}) {
  const result = await build({
    entryPoints: ['tools/catalog/' + entry], platform: 'browser', format: 'iife', charset: 'utf8',
    minify: true, bundle: true, write: false, metafile: true, target: 'es2023', define,
  })
  for (const input of Object.keys(result.metafile.inputs)) {
    if (/^(fixtures|src\/utx|tools\/lab)\//.test(input)) throw new Error('Unexpected catalog dependency ' + input)
  }
  return result.outputFiles[0]!.text
}

const worker = await bundle('worker.ts')
const main = await bundle('main.ts', { CATALOG_WORKER: JSON.stringify(worker) })
const template = await readFile('tools/catalog/index.html', 'utf8')
const style = await readFile('tools/catalog/style.css', 'utf8')
const notices = await Promise.all(['datelier/THIRD-PARTY-NOTICES.md', 'fast-png/LICENSE', 'fflate/LICENSE', 'iobuffer/LICENSE']
  .map(async name => name + '\n' + await readFile('node_modules/' + name, 'utf8')))
const html = template.replace('<!--style-->', () => `<style>${style}</style>`)
  .replace('<!--script-->', () => `<script>${main.replaceAll(/<\/script/gi, '<\\/script')}</script>`)
  + '\n<!--\n' + notices.join('\n').replaceAll('--', '—') + '\n-->\n'
await mkdir('dist', { recursive: true })
await writeFile('dist/ProAtHome-Catalog.html', html)
console.log('dist/ProAtHome-Catalog.html · ' + Math.round(Buffer.byteLength(html) / 1024) + ' KiB')
