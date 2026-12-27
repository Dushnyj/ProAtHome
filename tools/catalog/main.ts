import { createWorker } from './client.ts'
import type { Detail, Entry, Input, Query, Reply, Request, Scope, Status, Summary } from './protocol.ts'

function get<T extends HTMLElement = HTMLElement>(selector: string) {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error('Нет элемента: ' + selector)
  return node
}
function element<K extends keyof HTMLElementTagNameMap>(tag: K, value = '', className = '') {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = value
  return node
}

const n = new Intl.NumberFormat('ru-RU').format
const names: Record<Status, string> = {
  linked: 'Есть ссылки', plain: 'Без ссылок',
  exact: 'Точный путь', unique: 'По имени', ambiguous: 'Несколько вариантов',
  missing: 'Не найдено', unavailable: 'Недоступно', invalid: 'Неверная ссылка',
  ok: 'Доступно', partial: 'Частично', unsupported: 'Не поддерживается', error: 'Ошибка',
}
const colors: Record<Status, string> = {
  linked: 'neutral', plain: '',
  exact: 'good', unique: 'neutral', ambiguous: 'warn', missing: 'bad', unavailable: 'warn',
  invalid: 'bad', ok: 'good', partial: 'warn', unsupported: 'warn', error: 'bad',
}
const filters: Record<Scope, Status[]> = {
  rows: ['linked', 'plain'],
  links: ['exact', 'unique', 'ambiguous', 'missing', 'unavailable', 'invalid'],
  textures: ['ok', 'partial'],
  files: ['ok', 'partial', 'unsupported', 'error'],
}
const headings = { links: 'Ссылка из DAT', rows: 'Запись DAT', textures: 'Текстура UTX', files: 'Файл' }
const placeholders = { links: 'Имя, поле или ID · id:1086 level:1', rows: 'Имя, профиль или ключ · skillgrp id:1086',
  textures: 'Имя текстуры или путь пакета', files: 'Путь или профиль' }

const shell = get('#workspace')
const catalog = get('#catalog')
const search = get<HTMLInputElement>('#search')
const picker = get<HTMLSelectElement>('#status')
const tabs = document.querySelectorAll<HTMLButtonElement>('[data-tab]')
const folder = get<HTMLInputElement>('#folder')
const files = get<HTMLInputElement>('#files')
const progress = get<HTMLProgressElement>('#progress')
const count = get('#count')
const list = get('#list')
const track = get('#track')
const table = get('#window')
const noResults = get('#no-results')
const restriction = get('#restriction')
const inspector = get('#details')
const back = get('#back')
const issues = get('#issues')
const notice = get('#notice')
const narrow = matchMedia('(max-width: 760px)')
const say = (status: string) => { get('#live').textContent = status }
type Step = { card: Detail; query: Query; label: string; top: number; index: number; total: number }
const trail: Step[] = []

let worker: Worker | null = null
let summary: Summary
let seq = 0, pendingPage = 0, pendingDetail = 0, pendingPreview = 0
let typing: number | undefined
let query: Query = { scope: 'links', term: '', status: '' }
let relatedName = ''
let active = -1, total = 0, offset = 0, items: Entry[] = [], waitForSelection = false
let frame = 0
let card: Detail | undefined
let pendingPreviewNode: HTMLElement | null = null
let pendingCells = 0

function state(mode: 'busy' | 'empty' | 'ready' | 'error') {
  shell.dataset.state = mode
  get('#start').hidden = mode !== 'empty' && mode !== 'error'
  get('#scan').hidden = mode !== 'busy'
  catalog.hidden = mode !== 'ready'
  if (mode !== 'ready') {
    get('#summary').textContent = 'Локальная обработка'
    issues.hidden = true
  }
}

function report(message: string) {
  get('#notice span').textContent = message
  notice.hidden = false
}
get('#notice button').onclick = () => { notice.hidden = true }

function stop() {
  const previous = worker
  worker = null
  previous?.terminate()
  clearTimeout(typing)
  cancelAnimationFrame(frame)
  pendingPage = pendingDetail = pendingPreview = pendingCells = 0
  items = []
  total = 0
  active = -1
  relatedName = ''
  trail.length = 0
  card = undefined
  pendingPreviewNode = null
  table.replaceChildren()
  inspector.replaceChildren()
  notice.hidden = true
  catalog.classList.remove('show-details')
}

function unavailable(message: string) {
  stop()
  state('error')
  report(message)
  get('#browse').focus()
}
function send(request: Request) {
  try { worker?.postMessage(request) }
  catch (e) { unavailable(e instanceof Error ? e.message : 'Не удалось отправить запрос.') }
}

function open(input: HTMLInputElement) {
  const inputs: Input[] = []
  for (const file of input.files ?? []) {
    if (!/\.(dat|utx)$/i.test(file.name)) continue
    const path = file.webkitRelativePath || file.name
    inputs.push({ path: path.slice(path.indexOf('/') + 1), file })
  }
  input.value = ''
  if (!inputs.length) {
    report('В выбранном наборе нет файлов .dat или .utx. Текущий каталог не изменён.')
    return
  }
  stop()
  state('busy')
  progress.max = inputs.length
  progress.value = 0
  get('#current').textContent = 'Подготовка'
  get('#counter').textContent = '0 / ' + n(inputs.length)
  get('#cancel').focus()
  say('Индексация ресурсов')
  try {
    const current = createWorker()
    worker = current
    current.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (worker === current) receive(data)
      else if (data.kind === 'preview') data.bitmap.close()
    }
    current.onerror = () => { if (worker === current) unavailable('Не удалось запустить обработку ресурсов. Откройте каталог заново.') }
    current.onmessageerror = () => { if (worker === current) unavailable('Ошибка передачи данных каталога.') }
    send({ kind: 'open', inputs })
  } catch (e) { unavailable(e instanceof Error ? e.message : 'Не удалось открыть файлы.') }
}

folder.onchange = () => open(folder)
files.onchange = () => open(files)
get('#open-folder').onclick = get('#browse').onclick = () => folder.click()
get('#open-files').onclick = get('#pick').onclick = () => files.click()
get('#cancel').onclick = () => {
  stop()
  state('empty')
  get('#browse').focus()
  say('Индексация отменена.')
}

function ready(result: Summary) {
  summary = result
  state('ready')
  for (const button of tabs) {
    button.querySelector('span')!.textContent = n(result[button.dataset.tab as Scope])
  }
  get('#totals').textContent = `DAT: ${n(result.dat)}   ·   UTX: ${n(result.utx)}   ·   Строк: ${n(result.rows)}`
  get('#summary').textContent = `Найдено: ${n(result.resolved)} из ${n(result.links)} связей`
  issues.hidden = !result.failed
  issues.textContent = 'Требуют внимания: ' + n(result.failed)
  say(`Индексация завершена. Файлов: ${n(result.files)}. Требуют внимания: ${n(result.failed)}.`)
  change({ scope: result.links ? 'links' : result.textures ? 'textures' : result.rows ? 'rows' : 'files', term: '', status: '' })
  search.focus()
}

function change(next: Query, label = '', keepTrail = false, restore?: Step) {
  clearTimeout(typing)
  query = next
  relatedName = label
  if (!keepTrail) trail.length = 0
  back.hidden = !trail.length
  catalog.classList.remove('show-details')
  const { scope } = next
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.tab === scope))
  get('#heading').textContent = headings[scope]
  search.placeholder = placeholders[scope]
  search.value = query.term
  picker.replaceChildren(new Option('Все статусы', ''), ...(scope === 'files' ? [new Option('Требуют внимания', 'issues')] : []),
    ...filters[scope].map(k => new Option(names[k], k)))
  picker.value = query.status
  restriction.hidden = !query.related
  const restricted = get('#restriction span')
  restricted.textContent = restricted.title = label
  reset(restore)
}

function reset(restore?: Step) {
  waitForSelection = false
  pendingDetail = pendingPreview = pendingPage = pendingCells = 0
  pendingPreviewNode = null
  card = undefined
  active = -1
  total = offset = 0
  items = []
  list.removeAttribute('aria-activedescendant')
  table.replaceChildren()
  track.style.height = '0px'
  list.scrollTop = 0
  list.hidden = false
  noResults.hidden = true
  count.textContent = 'Поиск…'
  inspector.replaceChildren(element('p', 'Выберите строку в каталоге.'))
  get('#kind').textContent = 'Свойства'
  if (restore) {
    // Keep the filtered count: a jump back from a related query must use
    // the same virtual-to-physical scroll ratio as before the jump.
    total = restore.total
    track.style.height = extent() + 'px'
    list.scrollTop = restore.top
    active = restore.index
  }
  requestPage(Math.max(0, active - 32))
}

function startTab(scope: Scope) {
  change({ scope, term: '', status: '' })
}
for (const tab of tabs) tab.onclick = () => startTab(tab.dataset.tab as Scope)
issues.onclick = () => change({ scope: 'files', term: '', status: 'issues' })
get('#restriction button').onclick = () => change({ scope: query.scope, status: query.status, term: query.term })
function searchNow() {
  clearTimeout(typing)
  const term = search.value.trim()
  const status = picker.value as Query['status']
  if (query.term === term && query.status === status) return
  query = { ...query, term, status }
  reset()
}
search.oninput = () => {
  clearTimeout(typing)
  typing = window.setTimeout(searchNow, 140)
}
picker.onchange = searchNow
window.addEventListener('keydown', e => {
  if (shell.dataset.state !== 'ready' || e.defaultPrevented) return
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') {
    e.preventDefault()
    showList()
    search.focus()
    search.select()
  } else if (e.key === 'Escape' && document.activeElement !== search) {
    if (catalog.classList.contains('show-details')) showList()
    else if (trail.length) previous()
    else if (query.related) get('#restriction button').click()
  }
})

// Long catalogues can exceed Chromium's layout limit. The scrollbar maps to
// logical pixels, but every actual option and every key step is one full row.
const height = 56
const margin = 32
const pageSize = () => Math.min(512, Math.max(128, Math.ceil(list.clientHeight / height) + 2 * margin))
const extent = () => Math.min(total * height, 12_000_000)
function scrollRatio() {
  const physical = extent() - list.clientHeight
  return physical > 0 ? (total * height - list.clientHeight) / physical : 1
}
const virtualTop = () => list.scrollTop * scrollRatio()
const at = (index: number) => items[index - offset]
function requestPage(from: number) {
  list.setAttribute('aria-busy', 'true')
  pendingPage = ++seq
  send({ kind: 'query', query, offset: from, limit: pageSize(), seq })
}

function viewport() {
  if (!total || !list.clientHeight) return
  const top = virtualTop()
  const first = Math.max(0, Math.floor(top / height))
  const last = Math.min(total - 1, Math.ceil((top + list.clientHeight) / height) - 1)
  table.style.transform = `translateY(${Math.round(list.scrollTop + offset * height - top)}px)`
  if (!pendingPage && (!at(first) || !at(Math.min(last, first + pageSize() - margin - 1)))) {
    requestPage(Math.min(Math.max(0, first - margin), Math.max(0, total - pageSize())))
  }
}

list.onscroll = () => {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(viewport)
}
new ResizeObserver(viewport).observe(list)

function paintPage(page: Extract<Reply, { kind: 'page' }>) {
  pendingPage = 0
  list.setAttribute('aria-busy', 'false')
  total = page.total
  offset = page.offset
  items = page.items
  track.style.height = extent() + 'px'
  count.textContent = n(total) + ' / ' + n(summary[query.scope])
  list.hidden = !total
  noResults.hidden = !!total
  noResults.textContent = summary[query.scope] ? 'Совпадений нет. Измените запрос или статус.' :
    ({ links: 'В открытых DAT нет ссылок на текстуры.', rows: 'В открытых DAT нет доступных записей.',
      textures: 'В открытых UTX нет доступных текстур.',
      files: 'В каталоге нет файлов.' })[query.scope]
  const fragment = document.createDocumentFragment()
  for (const [i, item] of items.entries()) {
    const index = offset + i
    const row = element('div', '', 'row')
    row.id = 'entry-' + index
    row.dataset.index = String(index)
    row.setAttribute('role', 'option')
    row.setAttribute('aria-posinset', String(index + 1))
    row.setAttribute('aria-setsize', String(total))
    row.setAttribute('aria-selected', String(index === active))
    const title = element('span', item.title, 'title')
    const subtitle = element('span', item.subtitle, 'subtitle')
    const hint = element('small', item.hint, 'hint')
    title.title = item.title
    subtitle.title = item.subtitle
    hint.title = item.hint
    row.append(title, badge(item.status), subtitle, hint)
    fragment.append(row)
  }
  table.replaceChildren(fragment)
  if (total && active < 0) select(0, false, true)
  else if (waitForSelection && at(active)) select(active)
  syncOption()
  viewport()
}
function syncOption() {
  const selected = at(active)
  if (selected) list.setAttribute('aria-activedescendant', 'entry-' + active)
  else list.removeAttribute('aria-activedescendant')
}
function select(index: number, explicit = false, auto = false) {
  if (index < 0 || index >= total) return
  table.querySelector('[aria-selected=true]')?.setAttribute('aria-selected', 'false')
  active = index
  syncOption()
  document.getElementById('entry-' + index)?.setAttribute('aria-selected', 'true')
  const entry = at(index)
  waitForSelection = !entry
  if (!entry) {
    pendingDetail = pendingPreview = pendingCells = 0
    inspector.replaceChildren()
    requestPage(Math.max(0, index - margin))
  } else {
    if (!auto && !query.related) trail.length = 0
    inspect(entry.id)
  }
  if (explicit && narrow.matches) {
    catalog.classList.add('show-details')
    inspector.focus()
  }
}
function jump(index: number) {
  if (total <= 0) return
  index = Math.max(0, Math.min(index, total - 1))
  const start = index * height
  const top = virtualTop()
  const inside = list.clientHeight
  if (start < top) list.scrollTop = Math.floor(start / scrollRatio())
  else if (start + height > top + inside) list.scrollTop = Math.ceil((start + height - inside) / scrollRatio())
  select(index)
  viewport()
}

list.onclick = e => {
  if (!(e.target instanceof Element)) return
  const index = e.target.closest<HTMLElement>('.row')?.dataset.index
  if (index != null) { list.focus({ preventScroll: true }); select(Number(index), true) }
}
list.onkeydown = e => {
  const step = Math.max(1, Math.floor(list.clientHeight / height) - 1)
  const keys: Record<string, number> = {
    ArrowDown: active + 1, ArrowUp: active - 1, PageUp: active - step, PageDown: active + step, Home: 0, End: total - 1,
  }
  if (Object.hasOwn(keys, e.key)) { e.preventDefault(); jump(keys[e.key]!) }
  else if (e.key === 'Enter' && at(active)) { e.preventDefault(); select(active, true); inspector.focus() }
}
search.onkeydown = e => {
  if (e.key !== 'Enter' && e.key !== 'ArrowDown') return
  e.preventDefault()
  searchNow()
  list.focus()
  if (e.key === 'Enter' && active >= 0) select(active, true)
}
function showList() {
  catalog.classList.remove('show-details')
  list.focus({ preventScroll: true })
  viewport()
}
get('#to-list').onclick = showList

function badge(status: Status) {
  return element('span', names[status], 'badge status ' + colors[status])
}

function action(label: string, run: () => void) {
  const button = element('button', label, 'outline action')
  button.onclick = run
  return button
}

function remember() {
  if (!card) return
  trail.push({ card, query, label: relatedName, top: list.scrollTop, index: active, total })
  if (trail.length > 24) trail.shift()
}

function inspect(id: string) {
  pendingCells = 0
  pendingPreview = 0
  pendingPreviewNode = null
  card = undefined
  back.hidden = !trail.length
  inspector.replaceChildren(element('p', 'Чтение свойств…'))
  pendingDetail = ++seq
  send({ kind: 'detail', id, seq })
}

function previous() {
  const prior = trail.pop()
  if (!prior) return
  if (prior.query !== query) change(prior.query, prior.label, true, prior)
  if (narrow.matches) catalog.classList.add('show-details')
  inspect(prior.card.id)
  inspector.focus()
}
back.onclick = previous

function openDetail(id: string) {
  remember()
  inspect(id)
  inspector.focus()
}
function showRelated(item: Detail, scope: Scope, possible = false) {
  remember()
  change({ scope, term: '', status: '', related: possible ? 'possible:' + item.id : item.id },
    possible ? 'Возможные ссылки · ' + item.title : item.title, true)
  list.focus()
}
function preview(item: Entry, auto: boolean) {
  const area = element('div')
  area.id = 'preview'
  function load() {
    area.replaceChildren(element('p', 'Чтение текстуры…'))
    pendingPreviewNode = area
    pendingPreview = ++seq
    send({ kind: 'preview', seq, id: item.preview! })
  }
  if (auto) load()
  else {
    const show = action('Показать текстуру', load)
    show.className = 'outline show'
    area.append(show)
  }
  return area
}

function display(bitmap: ImageBitmap, seq: number) {
  try {
    if (seq !== pendingPreview || !pendingPreviewNode) return
    const canvas = element('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Нет доступа к холсту.')
    ctx.drawImage(bitmap, 0, 0)
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', 'Предпросмотр: ' + card!.title)
    if (Math.max(canvas.width, canvas.height) < 112) canvas.style.width = Math.min(148, canvas.width * 4) + 'px'
    pendingPreviewNode.replaceChildren(canvas)
    pendingPreviewNode = null
    pendingPreview = 0
  } catch { failure(seq, 'Не удалось отобразить текстуру.') }
  finally { bitmap.close() }
}

function propertyList(fields: Detail['fields']) {
  const props = element('dl')
  for (const [k,v] of fields) props.append(element('dt', k), element('dd', v))
  return props
}

function render(item: Detail) {
  pendingDetail = 0
  card = item
  get('#kind').textContent = headings[item.scope]
  inspector.replaceChildren(badge(item.status), element('h2', item.title), element('p', item.subtitle))
  inspector.scrollTop = 0
  if (item.scope === 'links') {
    if (item.status === 'ambiguous') inspector.append(element('p', 'Текстура не выбрана. Сравните пути и имена пакетов.'))
    if (item.status === 'unique') inspector.append(element('p', 'Короткое имя совпадает только с одной текстурой в пакете.'))
  }
  if (item.preview && item.status !== 'ambiguous') inspector.append(preview(item, !narrow.matches || catalog.classList.contains('show-details')))
  if (item.fields.length) inspector.append(propertyList(item.fields))
  if (item.record) inspector.append(action('Исходная запись DAT', () => openDetail(item.record!)))
  if (item.scope === 'rows') {
    if (item.uses) inspector.append(action('Ссылки из записи · ' + n(item.uses), () => showRelated(item, 'links')))
    if (item.peers?.length) {
      inspector.append(element('h3', 'Связанные записи'))
      for (const peer of item.peers) {
        const row = element('button', '', 'candidate')
        row.append(element('strong', peer.title), element('span', peer.subtitle), element('span', peer.hint))
        row.onclick = () => openDetail(peer.id)
        inspector.append(row)
      }
    }
    const show = action('Показать все поля', () => {
      pendingCells = ++seq
      show.textContent = 'Чтение записи…'
      show.disabled = true
      send({ kind: 'cells', id: item.id, seq })
    })
    show.id = 'show-fields'
    inspector.append(show)
  }
  if (item.scope === 'links' && item.targets.length) {
    inspector.append(element('h3', item.status === 'ambiguous' ? 'Кандидаты · ' + n(item.targets.length) : 'Текстура'))
    for (const target of item.targets) {
      const button = element('button', '', 'candidate')
      button.append(element('strong', target.title), element('span', target.subtitle), element('span', target.hint))
      button.onclick = () => openDetail(target.id)
      inspector.append(button)
    }
  }
  if (item.scope === 'textures') {
    if (item.uses) inspector.append(action('Где используется · ' + n(item.uses), () => showRelated(item, 'links')))
    else inspector.append(element('p', 'Нет однозначных ссылок из открытых DAT.'))
    if (item.possible) inspector.append(action('Возможные ссылки · ' + n(item.possible), () => showRelated(item, 'links', true)))
  }
  if (item.scope === 'files') {
    if (item.records) inspector.append(action('Записи таблицы · ' + n(item.records), () => showRelated(item, 'rows')))
    if (item.uses) {
      const dat = item.family === 'dat'
      inspector.append(action((dat ? 'Связи из файла' : 'Текстуры пакета') + ' · ' + n(item.uses),
        () => showRelated(item, dat ? 'links' : 'textures')))
    }
  } else {
    inspector.append(action('Сведения о файле ' + item.family.toUpperCase(), () => openDetail(item.file)))
  }
}

function failure(id: number | undefined, message: string) {
  if (id === undefined) { unavailable(message); return }
  if (id === pendingPage) {
    pendingPage = 0
    list.setAttribute('aria-busy', 'false')
    list.hidden = true
    count.textContent = 'Ошибка'
    noResults.hidden = false
    noResults.textContent = message
  } else if (id === pendingCells) {
    pendingCells = 0
    inspector.querySelector('#show-fields')?.replaceWith(element('p', message, 'bad'))
  } else if (id === pendingDetail) {
    pendingDetail = 0
    inspector.replaceChildren(element('p', message, 'bad'))
  } else if (id === pendingPreview && pendingPreviewNode) {
    pendingPreviewNode.replaceChildren(element('p', message))
    pendingPreviewNode = null
    pendingPreview = 0
  }
}

function receive(message: Reply) {
  switch (message.kind) {
    case 'progress':
      progress.max = Math.max(1, message.total)
      progress.value = message.done
      get('#counter').textContent = n(message.done) + ' / ' + n(message.total)
      get('#current').textContent = message.path
      break
    case 'ready': ready(message.summary); break
    case 'page': if (pendingPage === message.seq) paintPage(message); break
    case 'detail': if (pendingDetail === message.seq) render(message.item); break
    case 'cells':
      if (message.seq === pendingCells) {
        pendingCells = 0
        inspector.querySelector('#show-fields')?.replaceWith(element('h3', 'Все поля'), propertyList(message.fields))
      }
      break
    case 'preview': display(message.bitmap, message.seq); break
    case 'error': failure(message.seq, message.message); break
  }
}

state('empty')
window.addEventListener('pagehide', e => { if (!e.persisted) stop() })
