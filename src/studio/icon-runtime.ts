declare const ICON_DEPLOY_WORKER: string

// Both entry points use DATelier and UTX Engine. Keep one copy of their code
// in the portable HTML, and never keep a worker alive between operations.
export function createIconWorker(name:'icon-catalogue'|'icon-deploy') {
  const url = URL.createObjectURL(new Blob([ICON_DEPLOY_WORKER],{type:'text/javascript'}))
  try { return new Worker(url,{name}) }
  finally { URL.revokeObjectURL(url) }
}
