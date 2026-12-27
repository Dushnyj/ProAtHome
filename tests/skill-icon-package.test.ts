import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { openUtx } from 'utx-engine'
import { buildIconPackage, iconFromPng, packageFile } from '../src/skill-icons/package.ts'

const png = readFileSync('assets/skills/skill1086.png')
const a = iconFromPng(png,32)
const b = { width:32, height:32, rgba:new Uint8Array(4096).fill(103) }

test('a standalone, deterministic package stores identical pixels once, never a texture per rank', async () => {
  const built = await buildIconPackage([a,b,a])
  const reverse = await buildIconPackage([b,a])
  assert.deepEqual(built.bytes,reverse.bytes)
  assert.equal(built.paths[0],built.paths[2])
  assert.equal(built.paths[1],reverse.paths[0])
  const pkg = openUtx(packageFile,built.bytes)
  assert.equal(pkg.textures.length,2)
  assert.equal(pkg.otherExports,0)
  for (const [i,image] of [a,b].entries()) {
    const path = built.paths[i]!
    assert.match(path,/^I_[0-9a-f]{32}$/)
    assert.deepEqual(pkg.pixels(path).rgba,image.rgba)
    assert.equal(pkg.texture(path).levels.length,6)
    assert.equal(pkg.pixels(path,5).rgba.length,4)
  }
  const smaller = await buildIconPackage([a])
  assert.equal(smaller.paths[0],built.paths[0])
  assert.equal(openUtx(packageFile,smaller.bytes).textures.length,1)
  assert.notDeepEqual(built.bytes.slice(36,52),smaller.bytes.slice(36,52))
})

test('PNG adaptation and rejection of malformed assets', async () => {
  assert.equal(iconFromPng(png,64).rgba.length,64*64*4)
  assert.throws(() => iconFromPng(new Uint8Array(16),32))
  await assert.rejects(buildIconPackage([]))
  await assert.rejects(buildIconPackage([{...a,width:16}]))
  await assert.rejects(buildIconPackage([{...a,rgba:new Uint8Array(2)}]))
})
