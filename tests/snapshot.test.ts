import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { snapshot } from '../tools/snapshot-catalog.ts'

async function temp() {
  const parent = resolve('test-results')
  await mkdir(parent, { recursive: true })
  const root = await mkdtemp(join(parent, 'snapshot-'))
  const from = join(root, 'test-client')
  await mkdir(join(from, 'nested'), { recursive: true })
  return { root, from }
}

test('copies only DAT and UTX, pins each file and refuses to replace an earlier snapshot', async () => {
  const { root, from } = await temp()
  await writeFile(join(from, 'nested', 'a.Dat'), 'abc')
  await writeFile(join(from, 'b.UTX'), 'data')
  await writeFile(join(from, 'ignore.ini'), 'ignore')
  const listing = await snapshot(from, root)
  const base = join(root, 'fixtures/local')
  assert.deepEqual(JSON.parse(await readFile(join(base, 'snapshot.json'), 'utf8')), listing)
  assert.equal(listing.length, 2)
  assert.deepEqual(listing.find(f => f.path === 'nested/a.Dat'), { path: 'nested/a.Dat', bytes: 3,
    sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' })
  assert.deepEqual((await readdir(join(base, 'Scryde'))).sort(), ['b.UTX', 'nested'])
  await writeFile(join(from, 'b.UTX'), 'changed')
  await assert.rejects(snapshot(from, root))
  assert.equal(await readFile(join(base, 'Scryde/b.UTX'), 'utf8'), 'data')
  assert.equal(await readFile(join(from, 'b.UTX'), 'utf8'), 'changed')
})

test('no destination is created for empty, nested or overlapping inputs', async () => {
  const { root, from } = await temp()
  await assert.rejects(snapshot(from, root))
  await writeFile(join(from, 'file.dat'), 'abc')
  await assert.rejects(snapshot(root, root))
  await assert.rejects(snapshot(from, from))
  assert.deepEqual(await readdir(root), ['test-client'])
  assert.deepEqual((await readdir(from)).sort(), ['file.dat', 'nested'])
})
