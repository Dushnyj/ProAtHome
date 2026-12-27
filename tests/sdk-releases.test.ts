import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { archive, latestCompatible, packages, verifyAsset, type Release } from '../tools/sdk/releases.ts'

const sdk = packages[1]
const bytes = Uint8Array.of(12,34,56)
const hash = createHash('sha256').update(bytes).digest('hex')
function release(version:string,patch:Partial<Release>={}):Release {
  const {url,base,filename} = archive(sdk,version)
  return {tag_name:'sdk-v'+version,draft:false,prerelease:false,assets:[
    {name:filename,digest:'sha256:'+hash,size:bytes.length,browser_download_url:url},
    {name:'SHA256SUMS',digest:null,size:90,browser_download_url:base+'SHA256SUMS'},
  ],...patch}
}

test('SDK updates are stable, monotonic and constrained to the pinned major',()=>{
  const all = [release('1.10.0'),release('1.9.9'),release('1.10.1'),release('2.0.0'),
    release('1.12.0',{draft:true}),release('1.11.0',{prerelease:true}),
    release('1.13.0',{tag_name:'sdk-v1.13.0-beta.1'}),release('1.14.0',{tag_name:'v1.14.0'})]
  assert.equal(latestCompatible(sdk,'1.2.0',all).version,'1.10.1')
  assert.equal(latestCompatible(sdk,'1.10.1',all).version,'1.10.1')
  assert.throws(()=>latestCompatible(sdk,'1.10.2',all))
  assert.throws(()=>archive(sdk,'1.02.0'))
  assert.throws(()=>archive(sdk,'../latest'))
})

test('incomplete or substituted release assets cannot silently fall back or change origin',()=>{
  const current = release('1.2.0')
  for (const patch of [{size:0},{digest:null},{browser_download_url:'https://example.com/archive.tgz'}]) {
    const next = release('1.2.1')
    Object.assign(next.assets[0]!,patch)
    assert.throws(()=>latestCompatible(sdk,'1.2.0',[current,next]))
  }
  assert.throws(()=>latestCompatible(sdk,'1.2.0',[current,release('1.2.1',{assets:[]})]))
  const candidate = latestCompatible(sdk,'1.2.0',[current])
  const sums = hash+'  '+candidate.filename+'\n'
  assert.equal(verifyAsset(candidate,bytes,sums),'sha512-'+createHash('sha512').update(bytes).digest('base64'))
  assert.throws(()=>verifyAsset(candidate,Uint8Array.of(12,34,57),sums))
  assert.throws(()=>verifyAsset(candidate,bytes,sums.replace(candidate.filename,'other.tgz')))
  assert.throws(()=>verifyAsset({...candidate,digest:'sha256:'+'0'.repeat(64)},bytes,sums))
})

test('a clean checkout depends only on canonical release archives, not adjacent projects',()=>{
  const pkg = JSON.parse(readFileSync('package.json','utf8'))
  const lock = JSON.parse(readFileSync('package-lock.json','utf8')).packages
  for (const dep of packages) {
    const entry = lock['node_modules/'+dep.name]
    assert.equal(entry.resolved,archive(dep,entry.version).url)
    assert.equal(pkg.dependencies[dep.name],entry.resolved)
    assert.equal(lock[''].dependencies[dep.name],entry.resolved)
    assert.match(entry.integrity,/^sha512-[A-Za-z0-9+/]{86}==$/)
  }
})
