import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { archive, latestCompatible, packages, verifyAsset, type Release, type Sdk } from './sdk/releases.ts'

const mode = process.argv[2]
if (!process.env.npm_execpath || process.argv.length!==3 || (mode!=='--check' && mode!=='--write'))
  throw Error('Use npm run sdk:check or npm run sdk:update')

async function get(url:string, api=false) {
  const headers:Record<string,string> = {}
  if (api && process.env.GH_TOKEN) headers.Authorization = 'Bearer '+process.env.GH_TOKEN
  const response = await fetch(url,{headers,signal:AbortSignal.timeout(60000)})
  if (!response.ok) throw Error('HTTP '+response.status+': '+url)
  return response
}

async function list(sdk:Sdk) {
  const all:Release[] = []
  for (let page=1; page<=10; page++) {
    const url = 'https://api.github.com/repos/Dushnyj/'+sdk.repo+'/releases?per_page=100&page='+page
    const entries = await (await get(url,true)).json() as Release[]
    assert(Array.isArray(entries))
    all.push(...entries)
    if (entries.length<100) return all
  }
  throw Error('SDK release list too long to check safely')
}

type Entry = {version:string;resolved:string;integrity:string}
type Manifest = {dependencies:Record<string,string>}
async function state(root:string) {
  const manifest:Manifest = JSON.parse(await readFile(join(root,'package.json'),'utf8'))
  const lock = JSON.parse(await readFile(join(root,'package-lock.json'),'utf8'))
  assert.deepEqual(lock.packages[''].dependencies,manifest.dependencies)
  const entry = (sdk:Sdk):Entry => {
    const dep:Entry = lock.packages['node_modules/'+sdk.name]
    assert.equal(dep.resolved,archive(sdk,dep.version).url,'Unexpected SDK origin: '+sdk.name)
    assert.equal(manifest.dependencies[sdk.name],dep.resolved)
    return dep
  }
  return {manifest,entry}
}

const original = await state('.')
const targets = await Promise.all(packages.map(async sdk=>{
  const current = original.entry(sdk)
  const latest = latestCompatible(sdk,current.version,await list(sdk))
  const [bytes,sums] = await Promise.all([
    get(latest.url).then(r=>r.arrayBuffer()), get(latest.sums).then(r=>r.text()),
  ])
  const integrity = verifyAsset(latest,new Uint8Array(bytes),sums)
  const changed = latest.version!==current.version
  if (!changed) assert.equal(integrity,current.integrity,'Replaced release asset: '+sdk.name)
  console.log(sdk.name+': '+current.version+(changed?' → '+latest.version:' (verified)'))
  return {...latest,integrity,changed}
}))
const updates = targets.filter(t=>t.changed)
if (updates.length && mode==='--write') {
  // Resolve only the requested direct dependencies in an isolated npm project.
  // Never run install scripts, load a sibling checkout, or source a release URL from user input.
  await mkdir('.cache',{recursive:true})
  const temp = await mkdtemp('.cache/sdk-lock-')
  const files = ['package.json','package-lock.json']
  try {
    for (const file of files) await copyFile(file,join(temp,file))
    const env = {...process.env}
    delete env.GH_TOKEN
    delete env.GITHUB_TOKEN
    execFileSync(process.execPath,[process.env.npm_execpath,'install','--package-lock-only','--ignore-scripts',
      '--no-audit','--no-fund','--save-exact',...updates.map(t=>t.sdk.name+'@'+t.url)],{cwd:temp,env,stdio:'inherit'})
    const next = await state(temp)
    const expected = structuredClone(original.manifest)
    for (const target of targets) {
      const entry = next.entry(target.sdk)
      assert.equal(entry.version,target.version)
      assert.equal(entry.integrity,target.integrity,'npm archive differs from GitHub release')
      expected.dependencies[target.sdk.name] = target.url
    }
    assert.deepEqual(next.manifest,expected,'Unexpected change to package.json')
    for (const file of files) await copyFile(join(temp,file),file)
  } finally { await rm(temp,{recursive:true,force:true}) }
}
