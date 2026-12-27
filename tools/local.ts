import assert from 'node:assert/strict'
import { readFileSync, realpathSync, readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import type { Source } from '../src/catalog/index.ts'

const base = resolve('fixtures/local')
export const folder = join(base, 'Scryde')
type Sample = { path: string; bytes: number; sha256: string }

export function samples(): Source[] {
  const manifest = join(base, 'snapshot.json')
  for (const f of [folder, manifest]) assert.equal(realpathSync(f), f, 'Unexpected fixture path')
  const listing: Sample[] = JSON.parse(readFileSync(manifest, 'utf8'))
  const files = []
  for (const item of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    assert(!item.isSymbolicLink())
    if (item.isDirectory()) continue
    assert(item.isFile())
    files.push(relative(folder, join(item.parentPath, item.name)).replaceAll('\\','/'))
  }
  assert.deepEqual(files.sort(), listing.map(x => x.path).sort(), 'Fixture inventory differs from manifest')
  return listing.map(({ path, bytes: size, sha256 }) => {
    const file = join(folder, path)
    assert.equal(realpathSync(file), file)
    return { path, size, sha256, read: () => readFile(file) }
  })
}
