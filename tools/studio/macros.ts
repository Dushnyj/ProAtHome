import { macroSlotCount as count, sameMacros, type MacroSettings, type MacroSlot } from '../../src/macro-icons/settings.ts'
import { macroPreview, macroStock } from '../../src/macro-icons/render.ts'
import type { Outfit } from '../../src/sets/index.ts'
import type { Engine } from './engine.ts'
import { icon } from './art.ts'
import { $, esc, notice, option, problem } from './dom.ts'
import { tr } from './i18n.ts'
import { editArtwork, type DesignSource } from './icon-designer.ts'
import { plainDesign } from './icon-raster.ts'
import { paint, toImage, toText } from './icon-source.ts'
import { importMacros } from './macro-import.ts'
import { matchingArmor, packs, presetIcons, type Preset, type Pack } from './macro-presets.ts'
import { armorTypes, badgeGrades, type ArmorFamily, type ArmorGrade, type ArmorType, type BadgeGrade } from '../../src/macro-icons/armor.ts'

declare const ARMOR_GRADE_ICONS: Record<BadgeGrade,string>

function gradeBadge(grade:ArmorGrade, decorative = false) {
  const label = grade === 'special' ? tr('Особые','Special') : grade
  if (grade === 'NG' || grade === 'special')
    return `<small title="${label}">${grade === 'NG' ? 'NG' : '—'}</small>`
  return `<img class="game-pixel mc-grade" src="${ARMOR_GRADE_ICONS[grade]}" width="16" height="16" alt="${decorative ? '' : label}" title="${label}">`
}

type View = 'live'|'stock'|'result'
type Save = (settings: MacroSettings) => Outfit
const slotName = (n:number) => tr('Ячейка ','Slot ') + n
const standard = () => tr('Стандартно','Default')
const variant = () => tr('Ваш вариант','Your version')
const indices = Array.from({length:count},(_,i) => i+1)

export function macrosHtml() {
  const names = packs()
  return `<div id="mc">
    <section class="pane mc-board">
      <div class="mc-top"><h2>${tr('Значки','Icons')} <small>${count}</small></h2>
        <div class="mc-tabs" data-macro-views></div></div>
      <div class="mc-grid">${indices.map(i => `<button data-macro-slot="${i}" aria-label="${slotName(i)}">
        <canvas width="32" height="32"></canvas><span>${i}</span></button>`).join('')}</div>
      <div class="mc-caption"><span data-macro-total></span>
        <span>${tr('Один значок меняется у всех макросов с этим номером.','All macros using this number share the icon.')}</span></div>
    </section>
    <section class="pane mc-editor">
      <div class="mc-top"><h2 data-macro-title></h2><small>32 × 32 · DXT1</small>
        <div class="mc-step">
          <button class="bare" data-macro-prev aria-label="${tr('Предыдущая ячейка','Previous slot')}">${icon('next')}</button>
          <button class="bare" data-macro-next aria-label="${tr('Следующая ячейка','Next slot')}">${icon('next')}</button>
        </div></div>
      <div class="mc-options">
        <div class="mc-pair">
          <div><canvas data-macro-before></canvas><span data-macro-prior></span></div>
          ${icon('next')}
          <div><canvas data-macro-after></canvas><span>${variant()}</span></div>
          <div class="mc-single">
            <button class="secondary" data-macro-load>${icon('import')}${tr('Загрузить','Upload')}</button>
            <input type="file" multiple hidden data-macro-upload accept="image/png,image/jpeg,image/webp">
            <button class="secondary" data-macro-edit>${icon('settings')}${tr('Оформление','Design')}</button>
            <button class="bare" data-macro-standard>${icon('reset')}${standard()}</button>
          </div>
        </div>
        <div class="mc-strip"><span>1:1</span><div data-macro-strip></div></div>
        <div class="mc-shelf"><label for="mc-pack">${tr('Пресеты','Presets')}</label>
          <select id="mc-pack" data-macro-pack>${Object.entries(names).map(([v,n]) => option(v,n,false)).join('')}</select>
          <input type="color" hidden data-macro-color aria-label="${tr('Цвет серии','Series colour')}">
        </div>
        <div class="mc-armor-head" data-macro-filters hidden>
          <div>
            <input data-macro-search type="search" placeholder="${tr('Найти сет','Find a set')}"
              aria-label="${tr('Название сета или ID предмета','Set name or item ID')}" autocomplete="off">
            <select data-macro-grade aria-label="${tr('Грейд доспехов','Armour grade')}">
              <button type="button"><selectedcontent></selectedcontent></button>
              <option value="">${tr('Все','All')}</option>
              ${badgeGrades.map(g => `<option value="${g}">${gradeBadge(g,true)}<span>${g}</span></option>`).join('')}
              <option value="NG">NG</option>
              <option value="special">${tr('Особые','Special')}</option>
            </select>
          </div>
          <span>${tr('Тяж.','Heavy')}</span><span>${tr('Лёгк.','Light')}</span><span>${tr('Роба','Robe')}</span>
        </div>
        <div class="mc-choices" data-macro-choices></div>
        <div class="mc-series"><span data-macro-label aria-live="polite"></span>
          <button class="secondary" data-macro-all disabled></button></div>
        <div class="mc-scope">
          <button class="bare" data-macro-remove>${icon('close')}${tr('Убрать замену','Remove change')}</button>
          <label title="${tr('При вставке серии пропускать уже изменённые ячейки','Skip edited slots when inserting a series')}"><input type="checkbox" data-macro-empty>${tr('Сохранить свои','Keep my edits')}</label>
        </div>
      </div>
    </section></div>`
}

export function bindMacros(engine:Engine,initial:Outfit,connected:boolean,source:string,save:Save) {
  const host = $('#mc')
  const get = <T extends HTMLElement = HTMLButtonElement>(id:string) => $<T>('[data-macro-'+id+']',host)
  const grid = $('.mc-grid',host)
  const buttons = [...grid.querySelectorAll<HTMLButtonElement>('[data-macro-slot]')]
  const cells = buttons.map(b => $<HTMLCanvasElement>('canvas',b))
  const strip = get<HTMLElement>('strip')
  const gallery = get<HTMLElement>('choices')
  const pack = get<HTMLSelectElement>('pack')
  const filters = get<HTMLElement>('filters')
  const search = get<HTMLInputElement>('search')
  const grade = get<HTMLSelectElement>('grade')
  const color = get<HTMLInputElement>('color')
  const empty = get<HTMLInputElement>('empty')
  const input = get<HTMLInputElement>('upload')
  const live = connected && engine.macrosAvailable
  const prior = live ? source : standard()
  const installed = live ? engine.macroInstalled : macroStock
  const base = live ? engine.macroBase : macroStock
  const viewButtons = get<HTMLElement>('views')
  viewButtons.innerHTML = (live ? `<button data-view="live">${esc(prior)}</button>` : '') +
    `<button data-view="stock">${standard()}</button><button data-view="result">${variant()}</button>`
  get('prior').textContent = prior
  const prev = get('prev'), next = get('next'), all = get('all')
  let item = initial
  let current = 1
  let view:View = 'result'
  let list:Preset[] = []
  let catalog:Preset[] = []
  let serial = 0, pending = 0
  const cache = new WeakMap<MacroSlot,Uint8Array>()
  const palette = {numbers:'#187BC2',keys:'#A5416B'}
  const entry = (slot:number) => item.macros.slots.find(e => e.slot === slot)
  // Missing means "keep the pre-mod icon"; null explicitly restores stock
  // over a non-standard client. Never compare against our deployed result.
  const stockBase = (slot:number) => !live || engine.macroStandard[slot-1] === true
  const isStock = (slot:number) => {
    const record = entry(slot)
    return record ? record.image === null : stockBase(slot)
  }
  const original = (slot:number) => macroStock[slot-1]!
  const result = (slot:number) => {
    const change = entry(slot)
    if (!change) return base[slot-1]!
    if (change.image === null) return original(slot)
    if (!cache.has(change)) cache.set(change,macroPreview(toImage(change.image)))
    return cache.get(change)!
  }
  const displayed = (n:number) => view === 'stock' ? original(n) : view === 'live' ? installed[n-1]! : result(n)
  function render() {
    const change = entry(current)
    for (const n of indices) {
      const record = entry(n)
      const btn = buttons[n-1]!
      btn.classList.toggle('mc-saved',!!record)
      btn.setAttribute('aria-pressed',String(n === current))
      btn.tabIndex = n === current ? 0 : -1
      btn.title = slotName(n) + (record ? tr(' · В наборе',' · In set') : '')
      const bytes = displayed(n)
      if (drawn[n-1] !== bytes) { paint(cells[n-1]!,bytes); drawn[n-1] = bytes }
    }
    for (const b of viewButtons.querySelectorAll<HTMLElement>('button'))
      b.setAttribute('aria-pressed',String(b.dataset.view === view))
    get('title').textContent = slotName(current)
    prev.disabled = current === 1; next.disabled = current === count
    paint(get('before'),installed[current-1])
    paint(get('after'),result(current))
    strip.replaceChildren()
    const start = Math.max(1,Math.min(current-3,count-6))
    for (let n=start;n<start+7;n++) {
      const btn = document.createElement('button')
      btn.title = slotName(n)
      btn.setAttribute('aria-label',slotName(n))
      btn.setAttribute('aria-pressed',String(n === current))
      btn.onclick = () => choose(n)
      const canvas = document.createElement('canvas')
      paint(canvas,result(n)); btn.append(canvas); strip.append(btn)
    }
    get('total').textContent = tr('В наборе: ','In set: ') + item.macros.slots.length
    get('remove').disabled = !change
    get('standard').disabled = isStock(current)
    updateSeries()
  }
  const drawn:Uint8Array[] = []
  function startSlot() { return list.length === count ? 1 : current }
  function canInsert(series:Preset[],start:number) {
    return series.length > 0 && start + series.length - 1 <= count &&
      series.some((preset,i) => {
        const slot = start+i, record = entry(slot)
        if (empty.checked && record) return false
        if (pack.value === 'stock') return !isStock(slot) || !!record && stockBase(slot)
        return !record || !!record.design || record.image !== encoded.get(preset)
      })
  }
  function insertSeries(series:Preset[],start:number) {
    if (canInsert(series,start))
      replace(series.map((p,i) => use(p,start+i)).filter(e => !empty.checked || !entry(e.slot)))
  }
  function familySeries(button:HTMLButtonElement) {
    const family = list[Number(button.dataset.armorStart)]?.armor?.family
    return family ? list.filter(p => p.armor?.family === family) : []
  }
  function updateSeries() {
    const start = startSlot()
    const end = start+list.length-1
    const overflow = end > count
    all.disabled = !canInsert(list,start)
    all.textContent = !list.length ? tr('Вся серия','Full series') : overflow ?
      tr('Начать не позже №','Start by #') + (count-list.length+1) :
      tr('Вставить ','Insert ') + start + '–' + end
    const chosen = entry(current)
    // Two different sets can share one chest texture. Match the artwork,
    // not the first family that happens to use it.
    const matches = list.map((art,i) => pack.value === 'stock' && i+1 === current ?
      isStock(current) : chosen?.image === encoded.get(art))
    for (const btn of gallery.querySelectorAll<HTMLButtonElement>('[data-armor-start]'))
      btn.disabled = !canInsert(familySeries(btn),current)
    for (const btn of gallery.querySelectorAll<HTMLElement>('[data-macro-pick]'))
      btn.setAttribute('aria-pressed',String(matches[Number(btn.dataset.macroPick)]))
    const selected = list.filter((_,i) => matches[i])
    const label = get<HTMLElement>('label')
    label.textContent = selected.length > 1 ? tr('Общая иконка · ','Shared icon · ') + selected.length :
      selected[0]?.label ?? (list.length ? tr('Иконок: ','Icons: ') + list.length : '')
    label.title = selected.map(p => p.label).join(' / ')
  }
  function choose(n:number,focus=false) {
    if (n<1 || n>count) return
    current = n
    render()
    if (focus) buttons[n-1]!.focus({preventScroll:true})
    const btn = buttons[n-1]!
    const bounds = grid.getBoundingClientRect(), cell = btn.getBoundingClientRect()
    if (cell.top < bounds.top) grid.scrollTop += cell.top-bounds.top-4
    else if (cell.bottom > bounds.bottom) grid.scrollTop += cell.bottom-bounds.bottom+4
  }
  function replace(changes:MacroSlot[],remove?:number) {
    if (!host.isConnected) return
    const slots = new Map(item.macros.slots.map(e => [e.slot,e]))
    if (remove) slots.delete(remove)
    for (const e of changes) {
      const identical = e.image === null ? stockBase(e.slot) : !e.design && e.image === toText(base[e.slot-1]!)
      if (identical) slots.delete(e.slot)
      else slots.set(e.slot,e)
    }
    const next = {slots:[...slots.values()].sort((a,b) => a.slot-b.slot)}
    try {
      if (!sameMacros(item.macros,next)) item = save(next)
      view = 'result'
      render()
    } catch (e) { notice(problem(e),true) }
  }
  const encoded = new WeakMap<Preset,string>()
  function pick(p:Preset,i:number) {
    const title = esc(p.label)
    return `<button data-macro-pick="${i}" title="${title}" aria-label="${title}"><canvas></canvas></button>`
  }
  function armorRows() {
    if (!list.length) return `<span class="mc-no-armor">${tr('Сеты не найдены','No matching sets')}</span>`
    const families = new Map<ArmorFamily,Map<ArmorType,number>>()
    for (const [index,preset] of list.entries()) {
      const {family,type} = preset.armor!
      const row = families.get(family) ?? new Map<ArmorType,number>()
      row.set(type,index)
      families.set(family,row)
    }
    return [...families].map(([family,items]) => {
      const name = esc(family.name)
      const first = items.values().next().value
      const title = tr('Вставить все варианты: ','Insert all variants: ') + name
      const group = items.size > 1 ?
        `<button data-armor-start="${first}" title="${title}" aria-label="${title}">${tr('Все ','All ')}${items.size}</button>` : ''
      const cells = armorTypes.map(type => {
        const index = items.get(type)
        return index !== undefined ? pick(list[index]!,index) : '<span aria-hidden="true">—</span>'
      }).join('')
      return `<div class="mc-family" data-family="${name}" data-grade="${family.grade}">
        <div>${gradeBadge(family.grade)}<span>${name}</span>${group}</div>
        ${cells}</div>`
    }).join('')
  }
  function fillGallery() {
    const armor = pack.value === 'armor'
    list = armor ? matchingArmor(catalog,grade.value,search.value) : catalog
    gallery.innerHTML = armor ? armorRows() : list.map(pick).join('')
    gallery.scrollTop = 0
    for (const button of gallery.querySelectorAll<HTMLElement>('[data-macro-pick]')) {
      const preset = list[Number(button.dataset.macroPick)]!
      if (!encoded.has(preset)) encoded.set(preset,toText(preset.rgba))
      paint($('canvas',button),preset.armor || pack.value === 'stock' ? preset.rgba : macroPreview(preset.rgba))
    }
    updateSeries()
  }
  async function drawPack() {
    const id = ++serial
    const name = pack.value as Pack
    color.hidden = name !== 'numbers' && name !== 'keys'
    if (name === 'numbers' || name === 'keys') color.value = palette[name]
    filters.hidden = name !== 'armor'
    list = catalog = []
    all.disabled = true
    gallery.replaceChildren()
    try {
      const loaded = await presetIcons(name,palette)
      if (id !== serial || !host.isConnected) return
      catalog = loaded
      gallery.dataset.pack = name
      fillGallery()
    } catch (e) { if (id === serial) notice(problem(e),true) }
  }
  function use(p:Preset,slot:number):MacroSlot {
    return {slot,image:pack.value === 'stock' && list[slot-1] === p ? null : encoded.get(p)!}
  }
  function upload(files:File[]) {
    try { importMacros(host,files,current,result,replace) }
    catch (e) { notice(problem(e),true) }
  }
  grid.onclick = e => {
    const slot = (e.target as Element).closest<HTMLElement>('[data-macro-slot]')?.dataset.macroSlot
    if (slot) choose(Number(slot))
  }
  grid.onkeydown = e => {
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const key = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].indexOf(e.key)
    if (key<0) return
    e.preventDefault()
    choose([current-1,current+1,current-cols,current+cols,1,count][key]!,true)
  }
  viewButtons.onclick = e => {
    const side = (e.target as HTMLElement).closest('button')?.dataset.view
    if (side) { view = side as View; render() }
  }
  prev.onclick = () => choose(current-1)
  next.onclick = () => choose(current+1)
  pack.onchange = () => void drawPack()
  search.oninput = grade.onchange = fillGallery
  color.oninput = () => {
    if (pack.value === 'numbers' || pack.value === 'keys') palette[pack.value] = color.value
    cancelAnimationFrame(pending)
    pending = requestAnimationFrame(() => void drawPack())
  }
  gallery.onclick = e => {
    const group = (e.target as Element).closest<HTMLButtonElement>('[data-armor-start]')
    if (group) { insertSeries(familySeries(group),current); return }
    const i = Number((e.target as Element).closest<HTMLElement>('[data-macro-pick]')?.dataset.macroPick)
    if (list[i]) replace([use(list[i],current)])
  }
  function showName(e:Event) {
    const pick = (e.target as Element).closest<HTMLElement>('[data-macro-pick]')
    if (pick) get('label').textContent = pick.title
  }
  gallery.onpointerover = showName
  gallery.addEventListener('focusin',showName)
  gallery.onpointerleave = updateSeries
  empty.onchange = updateSeries
  all.onclick = () => insertSeries(list,startSlot())
  get('standard').onclick = () => replace([{slot:current,image:null}])
  get('remove').onclick = () => replace([],current)
  get('load').onclick = () => input.click()
  input.onchange = () => { const files = [...input.files ?? []]; input.value = ''; upload(files) }
  host.ondragover = e => {
    if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); host.classList.add('mc-drag') }
  }
  host.ondragleave = e => { if (!host.contains(e.relatedTarget as Node|null)) host.classList.remove('mc-drag') }
  host.ondrop = e => {
    e.preventDefault()
    host.classList.remove('mc-drag')
    if (host.querySelector('dialog[open]')) return
    const slot = (e.target as Element).closest<HTMLElement>('[data-macro-slot]')?.dataset.macroSlot
    if (slot) choose(Number(slot))
    upload([...e.dataTransfer?.files ?? []])
  }
  get('edit').onclick = () => {
    const selected = current
    const change = entry(selected)
    const sources:DesignSource[] = []
    function add(label:string,bytes:Uint8Array) {
      const text = toText(bytes)
      if (!sources.some(s => s.design.base === text)) sources.push({label,design:plainDesign(text)})
    }
    if (change?.image) sources.push({label:variant(),design:change.design ?? plainDesign(change.image)})
    if (change?.image === null) add(standard(),original(selected))
    add(tr('Исходная','Original'),base[selected-1]!)
    add(standard(),original(selected))
    if (live) add(prior,installed[selected-1]!)
    editArtwork(host,slotName(selected),sources,
      (design,rgba) => replace([{slot:selected,image:toText(rgba),design}]),macroPreview)
  }
  choose(current)
  void drawPack()
  return {
    sync(next:Outfit) { item = next; render() },
    dispose() { serial++; cancelAnimationFrame(pending) },
  }
}
