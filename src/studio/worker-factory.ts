export type WorkerName = 'utx' | 'icon-catalogue' | 'icon-deploy' | 'system-messages'

// URLs are relative to the document, including a GitHub Pages project subpath.
// The standalone build substitutes portable-workers.ts for this module.
export function createWorker(name: WorkerName) {
  const url = document.querySelector('#studio')?.getAttribute('data-' + name)
  if (!url) throw new Error('Missing worker: ' + name)
  return new Worker(url, { type: 'module', name })
}
