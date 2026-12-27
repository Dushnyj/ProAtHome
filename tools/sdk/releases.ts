import { createHash } from 'node:crypto'

export const packages = [
  {name:'datelier',repo:'DATelier'},
  {name:'utx-engine',repo:'UTXEngine'},
] as const
export type Sdk = (typeof packages)[number]
export type Release = {
  draft:boolean
  prerelease:boolean
  tag_name:string
  assets:{ name:string; size:number; digest:string | null; browser_download_url:string }[]
}

function parts(version:string) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) throw Error('Invalid SDK version: '+version)
  const numbers = version.split('.').map(Number)
  if (!numbers.every(Number.isSafeInteger)) throw Error('SDK version out of range')
  const [major,minor,patch] = numbers as [number,number,number]
  return {major,minor,patch}
}

export function archive(sdk:Sdk,version:string) {
  parts(version)
  const base = 'https://github.com/Dushnyj/'+sdk.repo+'/releases/download/sdk-v'+version+'/'
  const filename = sdk.name+'-'+version+'.tgz'
  return {base,filename,url:base+filename}
}

// Never follow /latest: another major can receive a release at any time.
export function latestCompatible(sdk:Sdk,current:string,releases:readonly Release[]) {
  let best = parts(current)
  let result:Release|undefined
  for (const r of releases) {
    if (r.draft || r.prerelease || !/^sdk-v\d+\.\d+\.\d+$/.test(r.tag_name)) continue
    const v = parts(r.tag_name.slice(5))
    if (v.major!==best.major || v.minor < best.minor || (v.minor===best.minor && v.patch < best.patch)) continue
    best = v
    result = r
  }
  if (!result) throw Error('No compatible stable release: '+sdk.repo+' '+current)
  const version = result.tag_name.slice(5)
  const {base,filename,url} = archive(sdk,version)
  const file = result.assets.find(f=>f.name===filename)
  const sums = result.assets.find(f=>f.name==='SHA256SUMS')
  if (!file || file.browser_download_url!==url || !sums || sums.browser_download_url!==base+'SHA256SUMS' ||
      !file.digest?.match(/^sha256:[a-f0-9]{64}$/) || file.size<1 || file.size>16*1024*1024 ||
      sums.size<1 || sums.size>1024) throw Error('Incomplete SDK release: '+url)
  return {sdk,version,url,filename,size:file.size,digest:file.digest,sums:sums.browser_download_url}
}

export function verifyAsset(release:ReturnType<typeof latestCompatible>, bytes:Uint8Array, sums:string) {
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  if (bytes.length!==release.size || release.digest!=='sha256:'+sha256 ||
      sums.trim()!==sha256+'  '+release.filename) throw Error('SDK checksum mismatch: '+release.filename)
  return 'sha512-'+createHash('sha512').update(bytes).digest('base64')
}
