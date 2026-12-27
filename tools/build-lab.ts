import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'

async function bundle(entry: string, define: Record<string, string> = {}) {
  const { outputFiles } = await build({
    entryPoints: ['tools/lab/' + entry], bundle: true, write: false,
    minify: true, target: 'es2023', platform: 'browser', format: 'iife', define,
  })
  return outputFiles[0]!.text
}

// A self-contained offline test bench. Only source code is bundled, never a fixture.
const worker = await bundle('worker.ts')
const main = await bundle('main.ts', { WORKER_CODE: JSON.stringify(worker) })
const template = await readFile('tools/lab/index.html', 'utf8')
const css = await readFile('tools/lab/style.css', 'utf8')
const html = template.replace('/* LAB_STYLE */', () => css).replace('/* LAB_SCRIPT */', () => main)
await mkdir('dist', { recursive: true })
await writeFile('dist/ProAtHome-UTX.html', html)
