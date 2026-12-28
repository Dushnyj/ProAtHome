import { readdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, relative, sep } from 'node:path'
import { gzipSync } from 'node:zlib'

const mount = '/ProAtHome/'
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png',
}

/** Reproduce the Pages subdirectory, gzip and HTTP caching. Precompress before
 * listening, and serve only exact, case-sensitive paths from the build. */
export async function servePages(port = 0) {
  const root = 'dist/site'
  const files = (await readdir(root,{recursive:true,withFileTypes:true}))
    .filter(entry=>entry.isFile()).map(entry=>join(entry.parentPath,entry.name))
  const assets = new Map<string,{type:string,body:Buffer,gzip:boolean}>()
  for (const file of files) {
    const name = relative(root, file).split(sep).join('/')
    if (name !== 'index.html' && !/^assets\/[\w-]+\.(js|png)$/.test(name)) continue
    const path = mount + name
    const bytes = await readFile(file)
    const gzip = !file.endsWith('.png')
    assets.set(path,{type:types[extname(file)] ?? 'application/octet-stream',body:gzip ? gzipSync(bytes) : bytes,gzip})
  }
  if (!assets.has(mount + 'index.html')) throw Error('Run npm run build first')
  const hits: {path:string,bytes:number}[] = []
  const server = createServer((req,res)=>{
    const path = req.url?.split('?')[0] ?? ''
    const asset = assets.get(path === mount ? mount+'index.html' : path)
    if (!asset) {
      res.writeHead(404).end()
      return
    }
    if (!import.meta.main) hits.push({path,bytes:asset.body.length})
    if (asset.gzip) res.setHeader('Content-Encoding','gzip')
    res.writeHead(200,{
      'Content-Type':asset.type, 'Content-Length':asset.body.length,
      'Cache-Control':asset.type.startsWith('text/html') ? 'no-cache' : 'max-age=600', 'X-Content-Type-Options':'nosniff',
    }).end(asset.body)
  })
  await new Promise<void>((resolve,reject)=>{
    server.once('error',reject)
    server.listen(port,'127.0.0.1',resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Expected a local TCP address')
  const url = 'http://127.0.0.1:'+address.port+mount
  const close = () => new Promise<void>((resolve,reject)=>{
    server.close(err=>err ? reject(err) : resolve())
    server.closeAllConnections()
  })
  return {url,hits,close}
}

if (import.meta.main) {
  const { url } = await servePages(4173)
  console.log('Pro at Home · ' + url + ' · Ctrl+C to stop')
}
