import type { EditorManifest } from './editor-assets.ts'
import type { Mod } from './mods.ts'
import { tr } from './i18n.ts'

const raw = document.querySelector('#studio')?.getAttribute('data-editors')
const manifest: EditorManifest | undefined = raw && document.createElement('link').relList.supports('modulepreload')
  ? JSON.parse(raw) : undefined
const requests = new Map<number, Promise<boolean>>()
let remaining = 1024 * 1024 // One budget per document, including return visits to Home.

// The module map is shared with import(). Fetch and parse, but do not evaluate
// any editor, start a worker, open a folder or relax the site's network policy.
function preload(id: number, priority: 'low' | 'high') {
  const prior = requests.get(id)
  if (prior) return prior
  const task = new Promise<boolean>(resolve => {
    const link = document.createElement('link')
    link.rel = 'modulepreload'
    link.href = manifest!.files[id]![0]
    link.fetchPriority = priority
    function finish(ok: boolean) {
      link.remove()
      resolve(ok)
    }
    link.onload = () => finish(true)
    link.onerror = () => finish(false)
    document.head.append(link)
  })
  requests.set(id, task)
  return task
}

// Never wait for preload hints. The normal dynamic import owns success,
// error recovery and routing even in browsers that ignore these hints.
export function editorProgress(status: HTMLElement, mod: Mod) {
  const ids = manifest?.editors[mod]
  if (!ids) return
  const label = document.createElement('span')
  const bar = document.createElement('progress')
  bar.max = ids.length
  bar.value = 0
  bar.setAttribute('aria-label', tr('Файлы редактора', 'Editor files'))
  const update = () => {
    label.textContent = bar.value === bar.max
      ? tr('Подготовка предпросмотра…', 'Preparing preview…')
      : tr(`Файлы редактора: ${bar.value} из ${bar.max}`, `Editor files: ${bar.value} of ${bar.max}`)
  }
  status.replaceChildren(label, bar)
  update()
  for (const id of ids) {
    void preload(id, 'high').then(ok => {
      if (!ok || !status.isConnected) return
      bar.value++
      update()
    })
  }
}

function canWarm() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  return navigator.onLine && !document.hidden && !connection?.saveData &&
    (!connection?.effectiveType || connection.effectiveType === '4g')
}

// Warm just one file at a time after a quiet period. Prefer active editors,
// then dependencies shared by several editors. No ticker while off the home
// page. A current request can finish and be reused even after navigation.
export function warmEditors(active: readonly Mod[]) {
  if (!manifest || !remaining) return
  const { files, editors } = manifest
  const score = new Map<number, number>()
  const names = Object.keys(editors) as Mod[]
  for (const mod of names) {
    const ids = editors[mod]
    const weight = active.includes(mod) ? 1 + names.length : 1
    for (const id of ids) score.set(id, (score.get(id) ?? 0) + weight)
  }
  const queue = [...score.keys()].filter(id => !requests.has(id))
    .sort((a,b) => score.get(b)! - score.get(a)! || files[a]![1] - files[b]![1])
  if (!queue.length) return
  let stopped = false, running = false, timer: number | undefined, idle: number | undefined
  function schedule() {
    if (stopped || running || !queue.length || !canWarm()) return
    if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(next)
    else timer = window.setTimeout(next, 100)
  }
  function next() {
    if (stopped || running || !canWarm()) return
    while (queue.length) {
      const id = queue.shift()!
      const cost = files[id]![1]
      if (requests.has(id) || cost > remaining) continue
      remaining -= cost
      running = true
      void preload(id, 'low').then(ok => {
        running = false
        if (ok) schedule()
      })
      return
    }
  }
  function pause() {
    window.clearTimeout(timer)
    if (idle !== undefined) cancelIdleCallback(idle)
  }
  function resume() {
    pause()
    if (document.readyState === 'complete' && canWarm()) timer = window.setTimeout(schedule, 2500)
  }
  resume()
  window.addEventListener('load', resume, { once: true })
  document.addEventListener('visibilitychange', resume)
  return () => {
    stopped = true
    pause()
    window.removeEventListener('load', resume)
    document.removeEventListener('visibilitychange', resume)
  }
}
