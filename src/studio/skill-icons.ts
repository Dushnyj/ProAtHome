import type { Outfit } from '../sets/index.ts'
import type { SkillIconSettings } from '../skill-icons/settings.ts'
import type { Client } from './client.ts'
import type { CastKind, IconCard, IconCatalogue } from './icon-catalogue.ts'
import { cardKey, installed, replacements, side } from './icon-choices.ts'
import { detailView } from './icon-detail.ts'
import { batchSelection } from './icon-selection.ts'
import { castNames, categoryNames, normalized, title } from './icon-labels.ts'
import { bindClassTree, classTreeButton, coverageHint } from './icon-tree.ts'
import { inBranch } from './icon-branches.ts'
import { pixels } from './icon-source.ts'
import { thumbnails } from './icon-thumbnails.ts'
import { artLength, hydrateArt } from './skill-art.ts'
import { $, button, esc, notice, option, problem } from './dom.ts'
import { icon } from './art.ts'
import { tr } from './i18n.ts'

import { bindSkillCatalogue, skillSearch } from './skill-catalogue.ts'

type Save = (next:SkillIconSettings) => Outfit
type Tab = 'skills' | 'talents' | 'edits'
type Filter = { tab:Tab; job:string; type:string; cast:CastKind|''; query:string }
const initial = (tab:Tab = 'skills'):Filter => ({ tab, job:'', type:'', cast:'', query:'' })
const isPassive = (c:IconCard) => c.categories.includes('PASSIVE')
export const skillIconsHtml = () => '<div id="si-editor"></div>'

export function bindSkillIcons(item:Outfit, client:Client, save:Save) {
  return bindSkillCatalogue($('#si-editor'),item,client,save,catalogue)
}

function catalogue(host:HTMLElement, data:IconCatalogue, item:Outfit, save:Save, folder?:string) {
  const tabs = { skills:tr('Умения','Skills'), talents:tr('Таланты','Talents'), edits:tr('В наборе','In set') }
  const names = categoryNames()
  const kinds = castNames()
  const layouts = { grid:tr('Сетка','Grid'), list:tr('Список','List') }
  const find = tr('Название или ID','Name or ID')
  const typeLabel = tr('Назначение умения','Skill function')
  host.innerHTML = `<section class="pane si-catalogue">
      <div class="si-picker" hidden></div>
      <div class="si-tabs">${(Object.keys(tabs) as Tab[]).map(t =>
        `<button data-tab="${t}">${tabs[t]}${t === 'edits' ? '<small></small>' : ''}</button>`).join('')}
        <div class="si-layout"><button class="bare" data-batch-toggle aria-pressed="false"
          title="${tr('Выбрать несколько иконок','Select multiple icons')}" aria-label="${tr('Выбрать несколько иконок','Select multiple icons')}">${icon('checks')}<span>${tr('Выбрать','Select')}</span></button>
          ${(['grid','list'] as const).map(key =>
          `<button class="bare" data-layout="${key}" title="${layouts[key]}" aria-label="${layouts[key]}">${icon(key)}</button>`).join('')}</div>
      </div>
      <div class="si-filter">${classTreeButton()}${skillSearch('skill',find)}
        <div class="si-kinds"><select data-type aria-label="${typeLabel}" title="${typeLabel}"></select>
          <select data-cast aria-label="${tr('Тип умения','Skill type')}"></select></div>
      </div>
      <div class="si-results" data-mode="grid"></div>
      <div class="si-batch-tools" hidden><span data-batch-count aria-live="polite"></span>
        <button class="bare" data-batch-all>${tr('Выбрать все','Select all')}</button>
        <button class="bare" data-batch-clear>${tr('Снять выбор','Clear selection')}</button></div>
      <div class="si-status"><span aria-live="polite"></span>${folder ? `<span>${icon('folder')}${esc(folder)}</span>` :
        button('folder',tr('Выбрать папку игры','Choose game folder'),'bare','folder')}</div>
    </section>
    <section class="pane si-detail"></section><section class="pane si-batch" hidden></section>`
  const grid = $('.si-results',host)
  const panel = $('.si-detail',host)
  const picker = $('.si-picker',host)
  const category = $<HTMLSelectElement>('[data-type]',host)
  const cast = $<HTMLSelectElement>('[data-cast]',host)
  const input = $<HTMLInputElement>('[data-find=skill]',host)
  const thumbs = thumbnails(data,$('.si-status',host))
  const cards = new Map(data.cards.map(c => [cardKey(c),c]))
  const index = new Map(data.cards.map(c => [c,normalized(c.nameRu + ' ' + c.nameEn)]))
  let filter = initial()
  const tree = bindClassTree(host,key => { filter.job = key; refresh() })
  let previous:{filter:Filter;scroll:number} | undefined
  let selected:IconCard | undefined
  let edits = replacements(item.skillIcons)
  const multi = $('[data-batch-toggle]',host)
  function commit(next:SkillIconSettings) {
    item = save(next)
    edits = replacements(item.skillIcons)
    if (batch.active) {
      const current = batch.firstVisible()
      batch.setActive(false)
      choose(current)
    }
    refresh(grid.scrollTop)
  }
  function switchMode() {
    detail.resetPreview()
    batch.setActive(!batch.active)
    refresh(grid.scrollTop)
    if (!batch.active) detail.render()
    multi.focus({preventScroll:true})
  }
  const batch = batchSelection(host,data,{settings:() => item.skillIcons,save:commit,leave:switchMode})
  multi.onclick = switchMode
  const detail = detailView(panel,{data,live:!!folder,
    settings:() => item.skillIcons, saved:(c,r,field) => edits.get(c,r,field),
    commit,
    go(c) {
      previous = undefined
      filter = initial(c.card === null ? 'skills' : 'talents')
      if (filter.tab === 'skills' && isPassive(c)) filter.type = 'PASSIVE'
      choose(c)
      refresh()
      reveal()
    },
    pick() {
      if (!selected || previous) return
      previous = {filter,scroll:grid.scrollTop}
      filter = initial(selected.card === null ? 'skills' : 'talents')
      refresh()
      input.focus()
    },
  })

  function choose(c:IconCard | undefined) {
    selected = c
    const panelOnly = c && edits.has(c) && !c.ranks.some(r => edits.get(c,r,'icon')) &&
      c.ranks.some(r => r.panel !== null && edits.get(c,r,'icon_panel'))
    detail.setCard(c,panelOnly ? 'icon_panel' : 'icon')
    panel.scrollTop = 0
  }

  function reveal() {
    grid.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
  }

  let pickRevision = 0
  function finishPick(key?:number) {
    if (!previous) return
    const job = ++pickRevision
    if (key!==undefined) {
      const ready = hydrateArt(data,[key])
      if (ready) {
        void ready.then(()=>{
          if (job===pickRevision && grid.isConnected) finishPick(key)
        }).catch(e=>{ if (job===pickRevision && grid.isConnected) notice(problem(e),true) })
        return
      }
    }
    const {filter:old,scroll} = previous
    previous = undefined
    filter = old
    if (key !== undefined) detail.replace(pixels(data.art[key]!))
    refresh(scroll)
    if (matchMedia('(max-width:765px)').matches) panel.scrollIntoView({block:'start'})
    else panel.querySelector<HTMLElement>('[data-do=choose]')?.focus({preventScroll:true})
  }

  function refresh(scroll = 0) {
    pickRevision++
    const {tab,job,type,query} = filter
    multi.hidden = !!previous
    picker.hidden = !previous
    panel.inert = !!previous
    if (previous && selected) picker.innerHTML = `<strong>${tr('Выберите иконку для ','Choose artwork for ')}${esc(title(selected))}</strong>
      <button class="bare">${icon('close')}${tr('Отмена','Cancel')}</button>`
    const inSet = data.cards.filter(edits.has)
    $('[data-tab=edits] small',host).textContent = String(inSet.length)
    for (const btn of host.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
      btn.hidden = !!previous && btn.dataset.tab === 'edits'
      btn.setAttribute('aria-pressed',String(tab === btn.dataset.tab))
    }
    tree.sync(job)
    if (input.value !== query) input.value = query
    const pool = (tab === 'edits' ? inSet : data.cards.filter(c => (c.card !== null) === (tab === 'talents')))
      .filter(c => inBranch(job,c.classes))
    // Passive talent grants belong only in the explicit Passive filter on the Skills tab.
    const defaults = tab === 'skills' ? pool.filter(c => !isPassive(c)) : pool
    const types = new Set(defaults.flatMap(c => c.categories))
    if (defaults.length < pool.length) types.add('PASSIVE')
    if (type && !types.has(type)) filter.type = ''
    const defaultLabel = tab === 'skills' ? tr('Без пассивных','Exclude passives') : tr('Все категории','All categories')
    category.innerHTML = option('',defaultLabel,!filter.type) + Object.entries(names)
      .filter(([k]) => types.has(k)).map(([k,name]) => option(k,name,k === filter.type)).join('')
    const q = normalized(query).replace(/^#/, '')
    const candidates = filter.type === 'PASSIVE' ? pool : defaults
    const byCategory = filter.type ? candidates.filter(c => c.categories.includes(filter.type)) : candidates
    const casts = new Set(defaults.flatMap(c => c.casts))
    cast.hidden = filter.type === 'PASSIVE' || !casts.size
    if (cast.hidden || filter.cast && !casts.has(filter.cast)) filter.cast = ''
    cast.innerHTML = option('',tr('Все типы','All types'),!filter.cast) +
      (Object.keys(kinds) as CastKind[]).filter(k => casts.has(k))
        .map(k => option(k,kinds[k],k === filter.cast)).join('')
    const visible = byCategory.filter(c => (!filter.cast || c.casts.includes(filter.cast)) &&
      (!q || index.get(c)!.includes(q) || String(c.id).includes(q)))
    if (q && /^\d+$/.test(q)) visible.sort((a,b) => Number(String(b.id) === q) - Number(String(a.id) === q))
    if (batch.active) batch.sync(visible)
    else if (!previous && (!selected || !visible.includes(selected))) choose(visible[0])
    // A donor can have different artwork on a higher rank or a separate panel
    // image. Present each available texture, not just level one.
    const entries = visible.flatMap(c => {
      if (!previous) return [{c,key:installed(c.ranks[0]!,'icon')!}]
      const keys = new Set(c.ranks.flatMap(r => [r.icon,r.panel,r.installedIcon,r.installedPanel]
        .filter((n):n is number => n != null)))
      return [...keys].filter(k => artLength(data,k)).map(key => ({c,key}))
    })
    thumbs.clear()
    // Variants such as Major Group Heal have the same visible name and art
    // but independent DAT IDs. Keep those IDs visible in grid mode too.
    const nameCounts = new Map<string,number>()
    for (const c of visible) {
      const name = normalized(title(c))
      nameCounts.set(name,(nameCounts.get(name) ?? 0)+1)
    }
    grid.innerHTML = entries.map(({c,key},i) => {
      const changed = !previous && edits.has(c)
      const label = title(c)
      const duplicate = nameCounts.get(normalized(label))! > 1
      const name = esc(label)
      const id = 'ID ' + c.id
      const pressed = batch.active ? batch.has(c) : !previous && c === selected
      return `<button data-entry="${cardKey(c)}" data-image="${key}" title="${name} · ${id}"${duplicate ? ' data-duplicate' : ''}
        tabindex="${(previous || batch.active ? !i : c === selected) ? 0 : -1}" aria-pressed="${pressed}">
        <span class="si-tile"><img width="${side(c)}" height="${side(c)}" alt="">${changed ? `<i>${icon('check')}</i>` : ''}</span>
        <span class="si-caption"><span>${name}</span><small>${id}</small></span></button>`
    }).join('') || `<p class="si-empty">${tab === 'edits' && !inSet.length ?
      tr('В наборе пока нет замен','No replacements in this set') : tr('Ничего не найдено','No results')}</p>`
    grid.querySelectorAll('img').forEach((img,i) => {
      const {c,key} = entries[i]!
      // The switch controls installation. The editor always shows the set,
      // except when picking a donor from the unmodified game catalogue.
      thumbs.add(img,!previous ? edits.first(c) ?? key : key)
    })
    grid.scrollTop = scroll
    $('.si-status span',host).textContent = (job ? tree.label(job) + ' · ' : tr('Найдено: ','Results: ')) + entries.length + coverageHint([job])
  }

  function showLayout(name:string) {
    grid.dataset.mode = name
    for (const btn of host.querySelectorAll<HTMLButtonElement>('[data-layout]')) {
      btn.setAttribute('aria-pressed',String(name === btn.dataset.layout))
    }
    reveal()
  }
  input.oninput = () => { filter.query = input.value; refresh() }
  category.onchange = () => { filter.type = category.value; refresh() }
  cast.onchange = () => { filter.cast = cast.value as Filter['cast']; refresh() }
  $('.si-tabs',host).onclick = e => {
    const btn = (e.target as Element).closest('button')
    if (btn?.dataset.layout) showLayout(btn.dataset.layout)
    if (!btn?.dataset.tab || btn.dataset.tab === filter.tab) return
    const tab = btn.dataset.tab as Tab
    filter = {...initial(tab),job:tab === 'edits' ? '' : filter.job}
    refresh()
  }
  picker.onclick = e => { if ((e.target as Element).closest('button')) finishPick() }
  host.onkeydown = e => {
    if (host.querySelector('dialog[open]')) return
    if (e.key === 'Escape' && batch.active && !(e.target instanceof HTMLInputElement && e.target.value)) {
      e.preventDefault()
      switchMode()
    }
    if (e.key === 'Escape' && previous) { e.preventDefault(); finishPick() }
  }
  // Keep the entire grid a single stop in the Tab order.
  grid.onkeydown = e => {
    if (batch.active && (e.ctrlKey || e.metaKey) && e.code === 'KeyA') {
      e.preventDefault()
      batch.addAll()
      return
    }
    const btn = (e.target as Element).closest('button')
    if (!btn || e.ctrlKey || e.metaKey || e.altKey) return
    const keys = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End']
    if (!keys.includes(e.key)) return
    e.preventDefault()
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const at = Array.prototype.indexOf.call(grid.children,btn)
    const last = grid.childElementCount - 1
    const to = [at-1,at+1,at-cols,at+cols,0,last][keys.indexOf(e.key)]!
    const target = grid.children[Math.max(0,Math.min(last,to))] as HTMLButtonElement
    btn.tabIndex = -1
    target.tabIndex = 0
    target.focus()
    if (!previous && !batch.active) target.click()
  }
  grid.onclick = e => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('[data-entry]')
    if (!btn) return
    if (previous) return finishPick(Number(btn.dataset.image))
    const c = cards.get(btn.dataset.entry!)
    if (!c) return
    if (batch.active) {
      const last = grid.querySelector<HTMLButtonElement>('[tabindex="0"]')
      if (last) last.tabIndex = -1
      btn.tabIndex = 0
      return batch.mark(c,btn)
    }
    if (c !== selected) {
      const old = grid.querySelector<HTMLButtonElement>('[aria-pressed=true]')
      if (old) { old.setAttribute('aria-pressed','false'); old.tabIndex = -1 }
      btn.tabIndex = 0
      btn.setAttribute('aria-pressed','true')
      choose(c)
    }
    if (matchMedia('(max-width:765px)').matches) panel.scrollIntoView({block:'start'})
  }
  showLayout('grid')
  refresh()
  return {
    isLoading:detail.isLoading,
    sync(next:Outfit) {
      if (item.skillIcons !== next.skillIcons) detail.resetPreview()
      item = next
      edits = replacements(item.skillIcons)
      refresh(grid.scrollTop)
      if (!batch.active) detail.render()
    },
    dispose() { detail.resetPreview(); batch.dispose(); tree.dispose(); thumbs.clear(); host.onkeydown = null },
  }
}
