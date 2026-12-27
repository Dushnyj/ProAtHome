declare const CATALOG_WORKER: string

export function createWorker(): Worker {
  const url = URL.createObjectURL(new Blob([CATALOG_WORKER], { type: 'text/javascript' }))
  try { return new Worker(url) }
  finally { URL.revokeObjectURL(url) }
}
