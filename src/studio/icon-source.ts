import type { Pixels } from 'utx-engine'
import { resize } from 'utx-engine/transfer'
import type { IconCatalogue } from './icon-catalogue.ts'
import { tr } from './i18n.ts'

import { createIconWorker } from './icon-runtime.ts'

// Only open DAT/UTX when entering this editor. An in-flight load survives a
// language or set change, but a different folder must never inherit its result.
type Cache = { root:FileSystemDirectoryHandle | undefined; revision:number; ready:Promise<IconCatalogue> }
let cached: Cache | undefined
export function loadIcons(root:FileSystemDirectoryHandle | undefined, revision:number, refresh = false) {
  if (!refresh && cached && cached.root === root && cached.revision === revision) return cached.ready
  const ready = new Promise<IconCatalogue>((resolve,reject) => {
    const worker = createIconWorker('icon-catalogue')
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (data.error) reject(new Error(data.error))
      else resolve(data.data)
    }
    worker.onerror = e => { worker.terminate(); reject(new Error(e.message)) }
    worker.onmessageerror = () => { worker.terminate(); reject(new Error(tr('Ошибка загрузки каталога','Failed to load catalogue'))) }
    try { worker.postMessage({root}) }
    catch (e) { worker.terminate(); reject(e) }
  })
  cached = {root,revision,ready}
  void ready.catch(() => { if (cached?.ready === ready) cached = undefined })
  return ready
}

export const toImage = (encoded:string) => Uint8Array.from(atob(encoded),c => c.charCodeAt(0))
export const toText = (bytes:Uint8Array) => btoa(String.fromCharCode(...bytes))
export function pixels(rgba:Uint8Array): Pixels {
  const size = Math.sqrt(rgba.length / 4)
  if (size !== 32 && size !== 64) throw new Error(tr('Нет изображения','No artwork'))
  return {width:size,height:size,rgba}
}
export function fit(image:Pixels, size:32|64, mode:'fit'|'crop'|'stretch', smooth:boolean) {
  const result = resize(image,size,size,mode,smooth)
  if (!('rgba' in result)) throw new Error(tr('Нужен цветной PNG','A colour PNG is required'))
  return result.rgba
}

export function paint(canvas:HTMLCanvasElement, bytes:Uint8Array | undefined) {
  if (!bytes?.length) { canvas.hidden = true; return }
  const {width,height} = pixels(bytes)
  canvas.classList.add('game-pixel')
  canvas.hidden = false
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(bytes),width,height),0,0)
}
