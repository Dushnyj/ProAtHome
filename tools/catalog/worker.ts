import { buildCatalog, type Catalog } from '../../src/catalog/index.ts'
import { browse } from './browse.ts'
import type { Request, Reply } from './protocol.ts'

type ReadJob = Extract<Request, { kind: 'preview' | 'cells' }>
type Handle = { cat: Catalog; view: ReturnType<typeof browse> }
let library: Handle | undefined
let pending: ReadJob | undefined
let active = false

function send(reply: Reply) {
  self.postMessage(reply, { transfer: reply.kind === 'preview' ? [reply.bitmap] : [] })
}

function fail(error: unknown, seq?: number) {
  send({ kind: 'error', message: error instanceof Error ? error.message : String(error),
    ...(seq !== undefined && { seq }) })
}

// A card can require a DAT or a UTX read, never both. Keep at most one running read and
// one pending selection. Query and navigation messages can still be answered while waiting.
async function processReads({ cat, view }: Handle) {
  active = true
  try {
    while (pending) {
      const job = pending
      pending = undefined
      try {
        if (job.kind === 'cells') {
          const fields = await view.cells(job.id)
          if (!pending) send({ kind: 'cells', seq: job.seq, fields })
          continue
        }
        const { width, height, rgba } = await cat.pixels(view.texture(job.id))
        if (pending) continue
        const scale = Math.min(1, 512 / Math.max(width, height))
        const image = new ImageData(new Uint8ClampedArray(rgba), width, height)
        const bitmap = await createImageBitmap(image, {
          resizeWidth: Math.max(1, Math.round(width * scale)),
          resizeHeight: Math.max(1, Math.round(height * scale)), resizeQuality: 'high',
        })
        if (pending) bitmap.close()
        else send({ kind: 'preview', seq: job.seq, bitmap })
      } catch (error) { if (!pending) fail(error, job.seq) }
    }
  } finally { active = false }
}

async function run(request: Request) {
  if (request.kind === 'open') {
    const cat = await buildCatalog(request.inputs.map(({ path, file }) => ({
      path, size: file.size, read: async () => new Uint8Array(await file.arrayBuffer()),
    })), { progress: (done, total, path) => send({ kind: 'progress', done, total, path: path || 'Сопоставление ссылок…' }) })
    library = { cat, view: browse(cat) }
    send({ kind: 'ready', summary: library.view.summary })
    return
  }
  if (!library) throw new Error('Сначала откройте ресурсы.')
  const { view } = library
  const { seq } = request
  if (request.kind === 'query') {
    send({ kind: 'page', seq, ...view.query(request.query, request.offset, request.limit) })
  } else if (request.kind === 'detail') {
    pending = undefined
    send({ kind: 'detail', seq, item: view.detail(request.id) })
  } else {
    pending = request
    if (!active) await processReads(library)
  }
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  void run(data).catch(e => fail(e, data.kind === 'open' ? undefined : data.seq))
}
