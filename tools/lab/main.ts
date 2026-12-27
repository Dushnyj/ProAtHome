import type { Pixels } from 'utx-engine'
import type { Envelope, Request, Reply, Selection } from './protocol.ts'

declare const WORKER_CODE: string

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id)
  if (!el) throw Error('Missing element: ' + id)
  return el as T
}

const file = element<HTMLInputElement>('file')
const search = element<HTMLInputElement>('search')
const color = element<HTMLInputElement>('color')
const thickness = element<HTMLInputElement>('thickness')
const save = element<HTMLButtonElement>('export')
const list = element('list')
const note = element('status')
const error = element('error')
const workerUrl = URL.createObjectURL(new Blob([WORKER_CODE], { type: 'text/javascript' }))

let worker: Worker
let revision = 0
let paths: string[] = []
let selected = ''
let timer = 0

function request(data: Request) {
  error.hidden = true
  const message: Envelope<Request> = { id: ++revision, data }
  worker.postMessage(message)
}

function fail(message: string) {
  save.disabled = true
  note.textContent = ''
  error.textContent = message
  error.hidden = false
  element('prompt').hidden = !element('workspace').hidden
}

function draw(id: string, pixels: Pixels) {
  const canvas = element<HTMLCanvasElement>(id)
  canvas.width = pixels.width
  canvas.height = pixels.height
  const ctx = canvas.getContext('2d')!
  ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.rgba), pixels.width, pixels.height), 0, 0)
}

function selection(): Selection {
  const hex = Number.parseInt(color.value.slice(1), 16)
  return { path: selected, color: [hex >> 16, (hex >> 8) & 255, hex & 255], width: thickness.valueAsNumber }
}

function preview() {
  save.disabled = true
  window.clearTimeout(timer)
  revision++ // invalidate any already-running job while the slider is moving
  element('width').textContent = thickness.value + ' px'
  element('hex').textContent = color.value.toUpperCase()
  timer = window.setTimeout(() => request({ type: 'preview', selection: selection() }), 45)
}

function filter() {
  const query = search.value.trim().toLowerCase()
  const matching = paths.filter(path => path.toLowerCase().includes(query))
  const active = matching.indexOf(selected)
  if (active > 0) {
    matching.splice(active, 1)
    matching.unshift(selected)
  }
  element('count').textContent = matching.length.toLocaleString('ru')
  list.replaceChildren()
  if (!matching.length) {
    list.textContent = 'Нет совпадений'
    return
  }
  let position = 0
  function page() {
    const more = document.createDocumentFragment()
    for (const path of matching.slice(position, position + 60)) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = path
      button.title = path
      button.setAttribute('aria-current', String(path === selected))
      button.onclick = () => {
        selected = path
        list.querySelector('[aria-current=true]')?.setAttribute('aria-current', 'false')
        button.setAttribute('aria-current', 'true')
        preview()
      }
      more.append(button)
    }
    position += 60
    if (position < matching.length) {
      const next = document.createElement('button')
      next.textContent = 'Показать ещё'
      next.className = 'more'
      next.onclick = () => { next.remove(); page() }
      more.append(next)
    }
    list.append(more)
  }
  page()
  list.scrollTop = 0
}

function receive(event: MessageEvent<Envelope<Reply>>) {
  const { id, data } = event.data
  if (id !== revision) return
  if (data.type === 'error') {
    fail(data.message)
  } else if (data.type === 'index') {
    paths = data.paths
    // A convenience selection in this demo only. The engine has no skill IDs or aliases.
    selected = paths.find(p => p === 'skill_i.skill1086') ?? paths[0]!
    element('package').textContent = data.filename
    element('total').textContent = paths.length.toLocaleString('ru') + ' текстур'
    search.value = ''
    filter()
    element('workspace').hidden = false
    note.textContent = ''
    preview()
  } else if (data.type === 'preview') {
    element('selected').textContent = data.path
    element('details').textContent =
      `${data.before.width} × ${data.before.height}   /   ${data.format}   /   MIP: ${data.levels}`
    draw('before', data.before)
    draw('after', data.after)
    note.textContent = ''
    save.disabled = false
  } else {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([data.bytes], { type: 'application/octet-stream' }))
    link.download = data.filename
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
    note.textContent = `Копия проверена. Изменено байт: ${data.changed}.`
    save.disabled = false
  }
}

file.onchange = () => {
  const chosen = file.files?.[0]
  if (!chosen) return
  file.value = ''
  window.clearTimeout(timer)
  worker?.terminate()
  worker = new Worker(workerUrl)
  worker.onmessage = receive
  worker.onerror = () => fail('Не удалось запустить обработчик пакета в браузере.')
  save.disabled = true
  element('workspace').hidden = true
  element('prompt').hidden = true
  note.textContent = 'Проверяем структуру пакета…'
  request({ type: 'open', file: chosen })
}

search.oninput = filter
color.oninput = thickness.oninput = preview
save.onclick = () => {
  save.disabled = true
  note.textContent = 'Сборка и повторная проверка…'
  request({ type: 'export', selection: selection() })
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-open]')) {
  button.onclick = () => file.click()
}
