import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { copyFile, lstat, mkdir, readdir, realpath, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

function contains(parent: string, child: string) {
  const part = relative(parent, child)
  return !isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep)
}

async function hash(path: string) {
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(path)) digest.update(chunk)
  return digest.digest('hex')
}

async function inventory(root: string) {
  const files: string[] = []
  async function visit(folder: string) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const file = join(folder, entry.name)
      assert(!entry.isSymbolicLink(), 'Не поддерживается ссылка: ' + file)
      if (entry.isDirectory()) await visit(file)
      else if (entry.isFile() && /\.(dat|utx)$/i.test(entry.name)) files.push(relative(root, file).split(sep).join('/'))
    }
  }
  await visit(root)
  return files.sort()
}

/** Developer fixture only. No overwrite, merge, or automatic deletion of previous snapshots. */
export async function snapshot(source: string, project: string) {
  const root = await realpath(source)
  let base = await realpath(project)
  const target = join(base, 'fixtures', 'local')
  assert(!contains(root, target) && !contains(target, root), 'Каталоги источника и снимка пересекаются.')
  const files = await inventory(root)
  assert(files.length, 'DAT и UTX не найдены.')
  for (const part of ['fixtures', 'local']) {
    base = join(base, part)
    await mkdir(base, { recursive: true })
    assert.equal(await realpath(base), base, 'Подмена пути к снимку.')
  }
  const folder = join(base, 'Scryde')
  const manifest = join(base, 'snapshot.json')
  assert(!(await readdir(base)).some(name => name.toLowerCase() === 'snapshot.json'), 'Манифест уже существует.')
  await mkdir(folder) // Exclusively claim a new tree, including on concurrent runs.
  const entries = []
  for (const path of files) {
    const from = join(root, path), to = join(folder, path)
    assert.equal(await realpath(from), from)
    const stat = await lstat(from)
    assert(stat.isFile())
    const sha256 = await hash(from)
    await mkdir(dirname(to), { recursive: true })
    await copyFile(from, to, constants.COPYFILE_EXCL)
    assert.equal((await lstat(to)).size, stat.size, path)
    assert.equal(await hash(to), sha256, path)
    entries.push({ path, bytes: stat.size, sha256 })
  }
  assert.deepEqual(await inventory(root), files, 'Состав клиента изменился во время копирования.')
  await writeFile(manifest, JSON.stringify(entries, null, 2) + '\n', { flag: 'wx' })
  return entries
}

if (import.meta.main) {
  const source = process.argv[2]
  assert(source && process.argv.length === 3 && isAbsolute(source), 'npm run snapshot:catalog -- <абсолютный путь клиента>')
  const entries = await snapshot(source, resolve(import.meta.dirname, '..'))
  console.log('Скопировано файлов:', entries.length, 'байт:', entries.reduce((sum, f) => sum + f.bytes, 0))
}
