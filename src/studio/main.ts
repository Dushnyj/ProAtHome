import * as sets from '../sets/index.ts'
import { parseSettings, type Settings } from '../cooldown/settings.ts'
import { Client } from './client.ts'
import { Engine } from './engine.ts'
import { Preview } from './preview.ts'
import { icon } from './art.ts'
import { $, button, dialog, download, esc, notice, option, problem, when } from './dom.ts'
import { controls, differences, enable, syncControl } from './controls.ts'
import { comparisons, home, outfits, restorePage, settingsPage } from './pages.ts'
import { enabled, mods, modTitle, owns, packages, plan, switches, type Mod } from './mods.ts'
import { themeHtml, bindTheme } from './theme.ts'
import { barsHtml, bindBars } from './bars.ts'
import { markerHtml, bindMarker } from './marker.ts'
import { highlightsHtml, bindHighlights } from './highlights.ts'
import { bindSkillIcons, skillIconsHtml } from './skill-icons.ts'
import { bindTriggers, triggersHtml } from './triggers.ts'
import { bindMacros, macrosHtml } from './macros.ts'
import { bindSystemMessages, systemMessagesHtml } from './system-messages.ts'
import { presetName as messagePresetName } from './message-labels.ts'
import { TargetEditor } from './targets.ts'
import { locale, tr } from './i18n.ts'
import { bindToolbar, heading } from './topbar.ts'

const engine = new Engine()
const preview = new Preview(engine)
const targets = new TargetEditor(engine)
const main = $('main')
let store: sets.Store | undefined
let library: sets.Library
let client: Client
let saved = false, dirty = false, initialized = false
const volatileEdits = new Set<string>()
const edits = new sets.EditHistory()
let saving: Promise<void> | undefined
let revision = 0
const active = () => sets.current(library)
const guard = (job: () => Promise<void>) => { void job().catch(e => notice(problem(e), true)) }
const page = () => location.hash.slice(1) || 'home'

const editor = () => mods.find(m => m === page())
const section = (mod: Mod) => mod === 'cooldown' ? 'settings' : mod

function commit(mod: Mod, next: sets.Library) {
  if (next !== library) {
    edits.record(section(mod), library, next)
    save(next)
    if (client.resources.some(r => r.issue) || mod === 'highlights' || mod === 'macros' || mod === 'systemMessages') refreshWarning()
  }
  return active()
}

function refreshWarning() {
  const warning = $('#warning')
  warning.innerHTML = client.banner(active(), editor())
  warning.hidden = !warning.innerHTML
}

function status() {
  const item = active()
  const scope = client.scope(editor())
  const focused = scope.find(r => r.view?.state === 'applied') ?? scope.find(r => r.connected) ?? scope[0]!
  const d = focused?.view
  document.body.dataset.client = d?.state ?? (focused?.copy ? 'file' : 'demo')
  const { changes, blocked, applied:legacyApplied } = plan(client.resources, item)
  const iconJob = client.iconChange(item)
  const messageJob = client.messages.change(item)
  const applied = !iconJob && !messageJob && !changes.length && !blocked && !client.messages.blocked(item) &&
    (legacyApplied || client.iconState === 'installed' || client.messages.applied)
  const badge = $('#saved')
  badge.dataset.saved = String(saved)
  badge.innerHTML = saved ? icon('check') + tr('Набор сохранён', 'Set saved') : dirty ? tr('Не сохранено', 'Not saved') :
    store ? tr('Сохранение…', 'Saving…') : tr('Только в этой вкладке', 'This tab only')
  badge.classList.toggle('amber', dirty || !store)
  const mod = editor()
  if (mod && main.querySelector('.edit-actions')) {
    $<HTMLInputElement>('#enabled').checked = enabled(mod,item)
    $<HTMLButtonElement>('[data-action="undo-edit"]').disabled = !edits.canUndo(library, section(mod))
    $<HTMLButtonElement>('[data-action="reset"]').disabled = !sets.canReset(item, section(mod))
  }
  const apply = $<HTMLButtonElement>('#apply')
  apply.disabled = focused?.copy ? focused.missingHighlights(item).length > 0 || focused.missingMacros(item) :
    !!client.standalone || !client.root || client.needsReconnect || blocked || client.messages.blocked(item) ||
      (!changes.length && !iconJob && !messageJob) ||
      iconJob === 'recover' || client.iconState === 'error' || dirty || !!main.querySelector('.msg-settings [aria-invalid=true]')
  const reverting = (changes.length > 0 || iconJob === 'restore' || messageJob === 'restore') &&
    (!iconJob || iconJob === 'restore') && messageJob !== 'apply' &&
    changes.every(r => r.changeFor(item) === 'restore')
  const names = (focused?.copy ? [focused] : changes).map(r => r.filename)
  if (iconJob && !focused?.copy) names.push(...client.skillFiles(item))
  if (messageJob && !focused?.copy) names.push(client.messages.filename)
  const files = names.join(', ')
  apply.title = focused?.copy || !files ? files : tr('Весь набор: ', 'Entire set: ') + files
  apply.innerHTML = focused?.copy ? icon('export') + (focused.mod === 'olympiad' ? tr('Скачать UGX', 'Download UGX') : tr('Скачать UTX', 'Download UTX')) :
    icon(reverting ? 'restore' : 'check') + (applied ? tr('Применено', 'Applied') : tr('Применить', 'Apply'))
}

// A drag may produce more samples than IndexedDB can commit. Keep a single
// write in flight, then persist the latest complete set library, including
// edits made while that write was pending. Apply awaits this entire drain.
async function persist(db: sets.Store) {
  try {
    let writing: number
    do {
      writing = revision
      await db.save(library)
    } while (writing !== revision)
    saved = true
    dirty = false
  } catch (e) {
    dirty = true
    notice(problem(e), true)
  } finally {
    saving = undefined
    status()
  }
}

function save(next: sets.Library) {
  if (library === next) return
  if (!store) {
    for (const s of next.sets) if (!library.sets.includes(s)) volatileEdits.add(s.id)
    for (const id of volatileEdits) if (!next.sets.some(s => s.id === id)) volatileEdits.delete(id)
  }
  library = next
  revision++
  saved = false
  if (store) saving ??= persist(store)
  status()
}

const visible = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue
    visible.unobserve(entry.target)
    const canvas = entry.target as HTMLCanvasElement
    const set = library.sets.find(s => s.id === canvas.dataset.thumb)
    if (!set || !canvas.isConnected) continue
    void engine.stillImage(set.enabled ? set.settings : null).then(bytes => {
      if (!canvas.isConnected) return
      canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(bytes), 32, 32), 0, 0)
    }).catch(e => {
      canvas.parentElement!.classList.add('failed')
      canvas.parentElement!.title = problem(e)
    })
  }
})
function editorControls(item: sets.Outfit) {
  const root = $('#controls')
  for (const fields of root.querySelectorAll('fieldset.fields')) fields.remove()
  root.insertAdjacentHTML('beforeend', controls(item, preview.skill))
  syncControl(item.settings)
  return item
}

interface BoundEditor {
  sync(item: sets.Outfit): void
  dispose?(): void
  isLoading?(): boolean
}

let bound: BoundEditor | undefined

function render() {
  if (!initialized) return
  bound?.dispose?.()
  bound = undefined
  visible.disconnect()
  const route = page(), mod = editor()
  if ($('nav').lang !== locale()) {
    document.documentElement.lang = $('nav').lang = locale()
    $('nav').setAttribute('aria-label', tr('Меню', 'Menu'))
    const nav = [['home', tr('Главная', 'Home')], ['sets', tr('Мои наборы', 'My sets')],
      ['restore', tr('Восстановление', 'Recovery')], ['settings', tr('Настройки', 'Settings')]] as const
    $('nav').innerHTML = nav.map(([key, label]) =>
      `<a class="route" href="#${key}">${icon(key)}<span>${label}</span></a>`).join('')
  }
  for (const a of document.querySelectorAll('nav a')) {
    if (a.getAttribute('href') === '#' + (mod ? 'home' : route)) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  $('#tools').innerHTML = heading(client, library)
  refreshWarning()
  const item = active()
  if (route === 'sets') {
    main.innerHTML = outfits(library, client)
    for (const canvas of main.querySelectorAll('canvas[data-thumb]')) visible.observe(canvas)
  }
  else if (route === 'restore') main.innerHTML = restorePage(client)
  else if (route === 'settings') main.innerHTML = settingsPage(client)
  else if (!mod) main.innerHTML = home(item)
  else {
    const scope = client.scope(mod)
    const resource = scope.find(r => r.connected) ?? scope[0] ?? client.resources[0]!
    const on = enabled(mod, item)
    const source = resource.blocked ? tr('Для отката', 'Backup') : resource.view ? tr('Сейчас в игре', 'In game now') :
      resource.copy ? tr('В файле', 'In file') : tr('Стандартно', 'Default')
    const undo = tr('Отменить последнее действие', 'Undo last edit')
    main.innerHTML = `<div class="heading editor-heading">
       <a href="#home" class="back" aria-label="${tr('На главную', 'Back to home')}">${icon('back')}</a><h1>${modTitle(mod)}</h1>
       ${enable(on)}
       <div class="edit-actions">
         ${button('undo-edit', '', 'bare', 'undo', `title="${undo} (Ctrl+Z)" aria-label="${undo}" aria-keyshortcuts="Control+z Meta+z"`)}
         ${button('reset', tr('Сбросить', 'Reset'), 'bare', 'reset', `title="${tr('Сбросить настройки', 'Reset settings')}" aria-label="${tr('Сбросить', 'Reset')}"`)}
       </div></div>
      ${mod === 'skillIcons' ? skillIconsHtml() :
        mod === 'triggers' ? triggersHtml() :
        mod === 'systemMessages' ? systemMessagesHtml() :
        mod === 'macros' ? macrosHtml() :
        mod === 'theme' ? themeHtml(client) :
        mod === 'highlights' ? highlightsHtml() :
        mod === 'marker' ? markerHtml(item, resource.connected) :
        mod === 'bars' ? barsHtml(source, resource.connected, client.standalone?.mod) :
        mod === 'targets' ? targets.html(source, resource.connected) : `
      <div class="columns" id="controls">${preview.html(!resource.connected, source)}</div>
      ${!resource.connected ? `<div class="reminder">${icon('info')}<span>${tr(
        'Демо. Подключите папку игры или откройте L2_SkillTime.utx для точного предпросмотра.',
        'Demo. Select your game folder or open L2_SkillTime.utx for an exact preview.')}</span>${button('file', tr('Открыть UTX отдельно', 'Open UTX file'), 'bare')}</div>` : ''}`}`
    if (mod === 'macros') bound = bindMacros(engine, item, resource.connected, source,
      next => commit(mod, sets.editMacros(library, next)))
    else if (mod === 'skillIcons') bound = bindSkillIcons(item, client,
      next => commit(mod, sets.editSkillIcons(library, next)))
    else if (mod === 'triggers') bound = bindTriggers(item, client,
      next => commit(mod, sets.editTriggers(library, next)),engine)
    else if (mod === 'systemMessages') bound = bindSystemMessages(item, client,
      next => commit(mod, sets.editSystemMessages(library, next)), status)
    else if (mod === 'theme') bound = bindTheme(engine, item, client,
      next => commit(mod, sets.editTheme(library, next)))
    else if (mod === 'highlights') bound = bindHighlights(engine, item, client,
      next => commit(mod, sets.editHighlights(library, next)))
    else if (mod === 'marker') bound = bindMarker(main, engine, item,
      next => commit(mod, sets.editMarker(library, next)))
    else if (mod === 'bars') bound = bindBars(engine, item, client, next => commit(mod, sets.editBars(library, next)))
    else if (mod === 'targets') bound = targets.attach(item, next => commit(mod, sets.editTargets(library, next)))
    else {
      preview.attach(editorControls(item))
      bound = { sync: next => preview.request(editorControls(next)), dispose: () => preview.clear() }
    }
  }
  status()
  guard(() => client.loadNeeded())
}
function navigate(route: string) {
  if (page() !== route) location.hash = route
  else render()
}
async function versions(item: sets.Outfit) {
  const select = `<select id="history" aria-label="${tr('Версия', 'Version')}">${item.history.map((v, i) => option(String(i), tr('№ ', '#') + (i + 1) + ' · ' + when(v.at), !i)).join('')}</select>`
  const answer = dialog(tr('История · ', 'History · ') + item.name, select +
    `<p>${tr('Текущая версия → сохранённая', 'Current version → saved version')}</p><div id="diff"></div>`, tr('Восстановить в наборе', 'Restore to set'))
  const history = $<HTMLSelectElement>('#history')
  const show = () => $('#diff').innerHTML = differences(item, item.history[Number(history.value)]!)
  history.onchange = show
  show()
  if (await answer) {
    const next = sets.restore(library, item.id, Number(history.value))
    edits.clear(item.id)
    save(next)
    render()
  }
}
async function compare() {
  const answer = dialog(tr('Сравнить наборы', 'Compare sets'), comparisons(library), '')
  const a = $<HTMLSelectElement>('#left'), b = $<HTMLSelectElement>('#right')
  a.onchange = b.onchange = () => {
    $('#diff').innerHTML = differences(library.sets.find(s => s.id === a.value)!, library.sets.find(s => s.id === b.value)!)
  }
  await answer
}
async function action(key: string, el: HTMLElement) {
  if (key === 'dismiss') { $('#notice').hidden = true; return }
  if (client.working) return
  if (bound?.isLoading?.() || main.querySelector('.emblems[aria-busy=true]')) {
    notice(tr('Иконка загружается…', 'Loading the icon…'))
    return
  }
  const id = el.closest<HTMLElement>('[data-id]')?.dataset.id ?? library.active
  const item = library.sets.find(s => s.id === id)!
  const group = el.closest<HTMLElement>('[data-package]')?.dataset.package
  const explicit = packages.find(k => k === group)
  const resource = explicit ? client.resource(explicit) : client.scope(editor()).find(r => r.view?.last)
  switch (key) {
    case 'folder': return el.closest('header') && client.needsReconnect ? client.reconnect() : client.choose()
    case 'refresh': return client.refresh()
    case 'file': $('#open').click(); return
    case 'forget': return client.forget()
    case 'apply-set':
      await saving
      if (dirty) throw Error(tr('Сначала разрешите конфликт сохранения наборов.', 'Resolve the save conflict first.'))
      return client.change('apply', item)
    case 'apply':
    case 'repeat':
    case 'archive':
    case 'recover':
    case 'undo':
    case 'restore-all':
    case 'restore-icons':
    case 'restore-messages':
    case 'undo-messages':
    case 'recover-messages':
    case 'archive-messages':
    case 'recover-icons':
    case 'restore': {
      if (key === 'apply' && client.standalone) return client.download(active())
      if (!client.root) return client.choose()
      await saving
      if (dirty && ['apply', 'repeat'].includes(key)) throw Error(tr('Сначала разрешите конфликт сохранения наборов.', 'Resolve the save conflict first.'))
      const set = key === 'repeat' ? sets.parseSnapshot(resource?.view?.last) : active()
      library = sets.checkpoint(library)
      await client.change(key === 'repeat' ? 'apply' : key, set, explicit)
      return
    }
    case 'undo-edit':
    case 'reset': {
      const current = editor()
      if (!current) return
      const part = section(current)
      if (key === 'undo-edit') save(edits.undo(library, part))
      else {
        const preset = messagePresetName(item.systemMessages.preset)
        const question = part === 'systemMessages'
          ? tr(`Сбросить только правки пресета «${preset}» для обоих языков? Остальные пресеты не изменятся.`,
            `Reset only your changes to “${preset}” for both languages? Other presets will not change.`)
          : tr('Вернуть стандартные настройки этой модификации в наборе?', 'Reset this mod to its defaults in the set?')
        if (!await dialog(tr('Сбросить настройки?', 'Reset settings?'), '<p>' + question + '</p>', tr('Сбросить', 'Reset'))) return
        if (editor() !== current || active() !== item) return
        commit(current, sets.resetSection(library, part))
      }
      bound?.sync(active())
      refreshWarning()
      return
    }
    case 'create': {
      const name = await dialog(tr('Новый набор', 'New set'), '', tr('Создать', 'Create'), { initial: '' })
      if (name !== undefined) save(sets.create(library, name))
      break
    }
    case 'choose': save(sets.select(library, id)); navigate('home'); return
    case 'copy': save(sets.duplicate(library, id)); break
    case 'rename': {
      const name = await dialog(tr('Переименовать набор', 'Rename set'), '', tr('Сохранить', 'Save'), { initial: item.name })
      if (name !== undefined) save(sets.rename(library, id, name))
      break
    }
    case 'delete':
      if (await dialog(tr('Удалить набор?', 'Delete set?'), tr(
        `<p>«${esc(item.name)}» и его версии будут удалены из браузера. Файлы игры не изменятся.</p>`,
        `<p>“${esc(item.name)}” and its versions will be removed from this browser. Game files will not change.</p>`), tr('Удалить', 'Delete'))) {
        save(sets.remove(library, id))
        edits.clear(id)
      }
      break
    case 'export':
      download('ProAtHome-' + item.name.replace(/[\\/:*?"<>|]/g, '-') + '.json', sets.exportSet(item))
      volatileEdits.delete(item.id)
      return
    case 'import': $('#import').click(); return
    case 'recover-set':
      save(sets.recover(library, resource?.view?.history[Number(el.dataset.row)]?.snapshot))
      navigate('sets'); return
    case 'versions': return versions(item)
    case 'compare': return compare()
  }
  render()
}

function update(key: keyof Settings, value: unknown) {
  const next = parseSettings({ ...active().settings, [key]: value })
  commit('cooldown', sets.edit(library, next))
  syncControl(next, key)
  preview.request(active(), key)
}

function bind() {
  bindToolbar(render)
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.repeat || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.code !== 'KeyZ') return
    if (document.querySelector('dialog[open]') ||
        e.target instanceof Element && e.target.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]')) return
    const undo = main.querySelector<HTMLButtonElement>('[data-action=undo-edit]:enabled')
    if (undo) { e.preventDefault(); undo.click() }
  })
  document.addEventListener('click', e => {
    if (!(e.target instanceof Element)) return
    const el = e.target.closest<HTMLElement>('button')
    if (!el) return
    if (el.dataset.action) guard(() => action(el.dataset.action!, el))
  })
  document.addEventListener('input', e => {
    const el = e.target
    if (editor() !== 'cooldown' || !(el instanceof HTMLInputElement) || !el.dataset.field || !['color', 'range'].includes(el.type)) return
    update(el.dataset.field as keyof Settings, el.type === 'range' ? el.valueAsNumber : el.value.toUpperCase())
  })
  document.addEventListener('change', e => {
    const el = e.target
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) return
    // Two quick gestures on the same slider are two actions. A checkpoint
    // closes the current gesture without changing the saved data.
    if (main.contains(el) && (el.type === 'range' || el.type === 'color' || editor() === 'systemMessages'))
      library = sets.checkpoint(library)
    try {
      if (el.id === 'active-set') { save(sets.select(library, el.value)); render() }
      else if (el.id === 'enabled' && el instanceof HTMLInputElement) {
        const mod = editor()
        if (!mod) return
        save(sets.setEnabled(library, switches[mod], el.checked))
        if (mod === 'triggers') bound?.sync(active())
        // The editor always previews this branch; only deployment changes.
        refreshWarning()
      }
      else if (editor() === 'cooldown' && el.dataset.hex) update(el.dataset.hex as keyof Settings, el.value.trim().replace(/^#?/, '#'))
      else if (editor() === 'cooldown' && el.dataset.field) {
        if (el instanceof HTMLInputElement && ['range', 'color'].includes(el.type)) return
        update(el.dataset.field as keyof Settings, el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value)
      }
    } catch (err) { notice(problem(err), true); render() }
  })
  for (const field of ['import', 'open']) {
    const input = $<HTMLInputElement>('#' + field)
    input.onchange = () => {
      const file = input.files?.[0]
      input.value = ''
      if (!file) return
      guard(async () => {
        if (field === 'open') {
          const mod = await client.file(file, editor())
          if (editor() !== mod) navigate(mod)
          return
        }
        if (file.size > sets.MAX_SET_BYTES) throw Error(tr('Слишком большой файл набора.', 'The set file is too large.'))
        const json = await file.text()
        save(sets.importSet(library, json))
        navigate('sets')
      })
    }
  }
  window.onhashchange = () => { render(); $('#body').scrollTo(0, 0) }
  const recheck = () => {
    if (document.hidden || !client.root || client.working || bound?.isLoading?.() || document.querySelector('dialog[open]')) return
    guard(() => client.refresh(false))
  }
  window.addEventListener('focus', recheck)
  document.addEventListener('visibilitychange', recheck)
  window.addEventListener('beforeunload', event => {
    if (client.working || (!saved && store) || volatileEdits.size || bound?.isLoading?.() || main.querySelector('dialog[open]')) { event.preventDefault(); event.returnValue = true }
  })
}
async function start() {
  document.documentElement.lang = locale()
  try {
    store = await sets.openStore()
    library = await store.load()
    saved = true
  } catch (e) {
    store?.close()
    store = undefined
    library = sets.fresh()
    notice(problem(e) + tr(' Изменения временные. Экспортируйте набор перед закрытием.', ' Changes are temporary. Export your set before closing.'), true)
  }
  client = new Client(engine, store)
  client.needsMessages = () => editor() === 'systemMessages' || active().systemMessagesEnabled ||
    page() === 'sets' || page() === 'restore'
  client.needsPackage = resource => {
    const mod = editor()
    return (mod !== undefined && owns(mod, resource.mod)) ||
      (page() === 'restore' && resource.mod !== 'marker') || resource.required(active()) ||
      (page() === 'sets' && library.sets.some(set => resource.required(set)))
  }
  engine.report = message => notice(message, true)
  client.changed = render
  await client.start()
  initialized = true
  bind()
  render()
}
guard(start)
