import type { IconCatalogue } from './icon-catalogue.ts'
import { hydrateArt } from './skill-art.ts'
import { notice, problem } from './dom.ts'
import { tr } from './i18n.ts'
import { paint, toImage } from './icon-source.ts'

/** Reuse one 2D context. Each thumbnail is materialised only when visible. */
export function thumbnails(data:IconCatalogue,status?:HTMLElement) {
  const urls = new Map<number|string,string>()
  const canvas = document.createElement('canvas')
  const pending = new WeakMap<HTMLImageElement,number|string>()
  const loading = document.createElement('span')
  loading.setAttribute('role','status')
  loading.textContent = tr('Загрузка иконок…','Loading icons…')
  const summary = status?.querySelector('span')
  let active = 0, generation = 0
  function busy(value:boolean) {
    if (!summary) return
    summary.hidden = value
    if (value) summary.after(loading)
    else loading.remove()
  }

  function show(img:HTMLImageElement,key:number|string) {
    if (!img.isConnected || pending.get(img)!==key) return
    const bytes = typeof key==='number' ? data.art[key] : toImage(key)
    if (!bytes?.length) { img.hidden = true; return }
    if (!urls.has(key)) {
      paint(canvas,bytes)
      urls.set(key,canvas.toDataURL())
    }
    img.src = urls.get(key)!
  }
  const observer = new IntersectionObserver(entries => {
    const groups = new Map<Promise<void>,Map<HTMLImageElement,number>>()
    for (const e of entries) {
      if (!e.isIntersecting) continue
      observer.unobserve(e.target)
      const img = e.target as HTMLImageElement
      const key = pending.get(img)
      if (key === undefined || !img.isConnected) continue
      if (typeof key==='number') {
        const ready = hydrateArt(data,[key])
        if (ready) {
          const group = groups.get(ready) ?? new Map<HTMLImageElement,number>()
          group.set(img,key)
          groups.set(ready,group)
          continue
        }
      }
      show(img,key)
    }
    const job = generation
    for (const [ready,group] of groups) {
      if (++active===1) busy(true)
      void ready.then(()=>{
        for (const [img,key] of group) show(img,key)
      }).catch(e=>{
        if (job===generation && [...group.keys()].some(img=>img.isConnected)) notice(problem(e),true)
      }).finally(()=>{
        if (job===generation && --active===0) busy(false)
      })
    }
  },{rootMargin:'140px'})
  return { add(img:HTMLImageElement,key:number|string) {
    img.classList.add('game-pixel')
    observer.unobserve(img)
    img.hidden = false
    const url = urls.get(key)
    if (url) {
      pending.delete(img)
      img.src = url
      return
    }
    img.removeAttribute('src')
    pending.set(img,key)
    observer.observe(img)
  },
    clear() { generation++; active=0; busy(false); observer.disconnect() } }
}
