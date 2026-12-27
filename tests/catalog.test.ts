import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.ts'
import { buildCatalog, type Source } from '../src/catalog/index.ts'
import { browse } from '../tools/catalog/browse.ts'

const { filename, bytes } = fixture()
const sample = { path: 'SysTextures/' + filename, size: bytes.length, read: () => bytes }
const fake = (path: string, text: string): Source => ({ path, size: text.length, read: () => Buffer.from(text) })

test('indexes independent files in stable path order, retaining failed originals without fake textures', async () => {
  const cat = await buildCatalog([fake('Textures/Z.utx','bad'), sample, fake('system/X.dat','ActiveAnticheatCrypt')])
  assert.deepEqual(cat.files.map(f => f.path), ['system/X.dat', sample.path, 'Textures/Z.utx'])
  assert.equal(cat.files[0]!.state, 'unsupported')
  assert.equal(cat.files[0]!.code, 'ActiveAnticheatCrypt')
  assert.equal(cat.textures.length, 2)
  assert.equal(cat.resolve('sample.tile').target?.path, 'Group.Tile')
  assert.equal(cat.resolve('Z.xxx').status, 'unavailable')
  assert.equal((await cat.pixels(cat.textures[0]!)).rgba.length, 256)
  assert.deepEqual(cat.uses(cat.textures[0]!), [])
  const view = browse(cat)
  const list = view.query({scope: 'textures', status: '', term: 'Sample'}, 1, 10)
  assert.equal(list.items.length, 1)
  assert.equal(list.total, 2)
  assert.equal(view.query({scope: 'files', status: 'issues', term: ''}, 0, 10).total, 2)
  assert.equal(view.query({scope: 'files', status: 'issues', term: '.dat'}, 0, 10).total, 1)
  assert.throws(() => view.detail('t9999'))
  assert.throws(() => view.query({scope: 'files', status: '', term: ''}, 0, 100000))
})

test('unsafe source paths and path collisions are rejected before the first read', async () => {
  let reads = 0
  const p = { ...sample, read: () => { reads++; return bytes } }
  for(const path of ['a/../Sample.utx','/Sample.utx','C:\\test.utx','SysTextures//Sample.utx','https://server/x.dat','x.dds']) {
    await assert.rejects(buildCatalog([{ ...p, path }]))
  }
  await assert.rejects(buildCatalog([p, { ...p, path: 'systextures\\SAMPLE.UTX' }]))
  assert.equal(reads, 0)
})

test('stale source, expected hash mismatch, failed readers, and cancellation are isolated', async () => {
  const buf = Buffer.from(bytes)
  const cat = await buildCatalog([{ ...sample, read: () => buf },
    { ...sample, path: 'a/b.utx', sha256: '0'.repeat(64) },
    { ...sample, path: 'a/x.dat', read: () => { throw Error('unreadable') } }])
  assert.equal(cat.files.filter(f => f.state === 'error').length, 2)
  assert.equal(cat.textures.length, 2)
  buf[buf.length - 1] = 0
  await assert.rejects(cat.pixels(cat.textures[0]!))
  const controller = new AbortController()
  await assert.rejects(buildCatalog([sample], { signal: controller.signal, progress() { controller.abort() } }),
    { name: 'AbortError' })
})
