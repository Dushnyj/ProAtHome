import type { Outfit } from '../sets/index.ts'
import type { TriggerSettings } from '../triggers/settings.ts'
import type { Client } from './client.ts'
import type { Engine } from './engine.ts'
import type { IconCatalogue, TriggerCard, TriggerRank } from './icon-catalogue.ts'
import { replacements } from './icon-choices.ts'
import { jobName, castNames, title } from './icon-labels.ts'
import { bindClassFilters, classTreeButton, coverageHint } from './icon-tree.ts'
import { inBranch } from './icon-branches.ts'
import { thumbnails } from './icon-thumbnails.ts'
import { bindSkillCatalogue, skillSearch } from './skill-catalogue.ts'
import { bindTriggerHud } from './trigger-hud.ts'
import { triggerDetail } from './trigger-detail.ts'
import { addTriggers, filterTriggers, initialFilter, selectionRange, type TriggerTab } from './trigger-selection.ts'
import { $, esc, option } from './dom.ts'
import { icon } from './art.ts'
import { tr } from './i18n.ts'

type Save = (next:TriggerSettings) => Outfit
export const triggersHtml = () => '<div id="tr-editor"></div>'

export function bindTriggers(item:Outfit,client:Client,save:Save,engine:Engine) {
  return bindSkillCatalogue($('#tr-editor'),item,client,save,(host,data,next,commit,folder)=>
    catalogue(host,data,next,commit,client,engine,folder))
}

function layout(folder?:string) {
  const tabs = {buff:tr('Баффы','Buffs'),selected:tr('В наборе','In set'),native:tr('Уже в триггерах','Already triggers')}
  const labels = {grid:tr('Сетка','Grid'),list:tr('Список','List')}
  const flags = [
    ['selected','unselected',tr('Выбранные','Selected'),tr('Невыбранные','Unselected')],
    ['shared','unique',tr('Общие','Shared'),tr('Уникальные','Exclusive')],
    ['enchanted','ordinary',tr('С заточкой','Enchantable'),tr('Без заточки','No enchants')],
    ['seasonal','',tr('Сезон Scryde X','Scryde X season'),''],
  ] as const
  const filter = tr('Фильтры','Filters')
  return `<section class="pane si-catalogue">
    <div class="si-tabs">${Object.entries(tabs).map(([key,text])=>
      `<button data-tr-tab="${key}">${text} <small></small></button>`).join('')}
      <div class="si-layout">
        <button class="bare" data-tr-batch>${icon('checks')}${tr('Выбрать','Select')}</button>
        ${(['grid','list'] as const).map(key=>`<button class="bare" data-layout="${key}"
          title="${labels[key]}" aria-label="${labels[key]}">${icon(key)}</button>`).join('')}</div>
    </div>
    <div class="si-filter">${classTreeButton()}${skillSearch('trigger',tr('Название или ID','Name or ID'))}
      <div class="si-kinds">
        <select data-tr-kind aria-label="${tr('Тип умения','Skill type')}"></select>
        <button class="secondary" data-tr-filters aria-expanded="false">${filter} <span></span></button>
      </div>
    </div>
    <div class="tr-options" hidden>${flags.map(([a,b,label,other])=>`<div>
      <button data-flag="${a}" data-exclude="${b}">${label}</button>${b?
        `<button data-flag="${b}" data-exclude="${a}">${other}</button>`:''}</div>`).join('')}
      <button class="bare" data-tr-reset>${tr('Снять фильтры','Clear filters')}</button>
    </div>
    <div class="si-results" data-mode="grid"></div>
    <div class="tr-actions" hidden>
      <span data-marks aria-live="polite"></span><button class="bare" data-tr-all>${tr('Все найденные','All results')}</button>
      <button class="bare" data-tr-none>${tr('Снять выделение','Deselect')}</button>
      <button class="secondary" data-tr-remove>${tr('Убрать','Remove')}</button>
      <button class="primary" data-tr-add>${tr('Добавить','Add')}</button>
    </div>
    <div class="si-status"><span aria-live="polite"></span>${folder ? `<span>${icon('folder')}${esc(folder)}</span>` :
      `<button data-action="folder" class="bare">${icon('folder')}${tr('Выбрать папку игры','Choose game folder')}</button>`}</div>
  </section>
  <aside class="tr-right">
    <section class="pane tr-hud"></section>
    <section class="pane tr-picked">
      <div class="tr-head"><h3>${tr('Триггеры','Triggers')} · <span data-tr-count></span></h3>
        <button class="bare" data-tr-clear>${tr('Очистить','Clear')}</button></div>
      <div class="tr-strip"></div>
      <div class="tr-detail"></div>
    </section>
  </aside>`
}

function catalogue(host:HTMLElement,data:IconCatalogue,item:Outfit,save:Save,client:Client,engine:Engine,folder?:string) {
  host.innerHTML = layout(folder)
  const hud = bindTriggerHud($('.tr-hud',host),client,data,item,engine,!!folder)
  const grid = $('.si-results',host), list = $('.tr-strip',host), detail = $('.tr-detail',host)
  const input = $<HTMLInputElement>('[data-find=trigger]',host)
  const type = $<HTMLSelectElement>('[data-tr-kind]',host)
  const cards = new Map(data.triggers.map(c=>[c.id,c]))
  const buffs = data.triggers.filter(c=>c.category==='buff')
  const labels = new Map<string,number>()
  for (const c of data.triggers) labels.set(title(c),(labels.get(title(c)) ?? 0)+1)
  const thumbs = thumbnails(data,$('.si-status',host))
  const filter = initialFilter()
  const native = data.triggers.filter(c=>c.category==='native')
  const tree = bindClassFilters(host,keys=>{filter.jobs=keys;refresh(true)},()=>{
    if (filter.tab !== 'selected') return filter.tab === 'native' ? native : buffs
    const ids = selected()
    return buffs.filter(c=>ids.has(c.id))
  })
  const actions = $('.tr-actions',host)
  const multi = $('[data-tr-batch]',host)
  const marks = new Set<number>()
  let last:number|undefined
  let batch = false
  let visible:TriggerCard[] = []
  let layoutKey = ''
  let current = cards.get(item.triggers[0]?.id ?? 0)
  let edits = replacements(item.skillIcons)
  let confirm:HTMLDialogElement | undefined
  let active = true
  const selected = () => new Map(item.triggers.map(v=>[v.id,v]))
  function thumbnail(img:HTMLImageElement,c:TriggerCard,r:TriggerRank) {
    const key = item.skillIconsEnabled && edits.get(c,r,'icon')?.image
    thumbs.add(img,key || r.icon)
  }
  const draw = triggerDetail(detail,{cards,thumbnail,variant:thumbs.add,adjust,preview:(id,level)=>hud.sync(item,id,level),select:focus})
  function focus(card:TriggerCard | undefined) {
    current = card
    const level = draw(card,card && item.triggers.find(v=>v.id===card.id))
    hud.sync(item,card?.id,level)
    for (const b of list.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.dataset.trPick === String(card?.id)))
  }
  function commit(next:TriggerSettings) {
    item = save(next)
    marks.clear()
    batch = false
    last = undefined
    refresh()
  }
  function remove(ids:ReadonlySet<number>) {
    commit(item.triggers.filter(v=>!ids.has(v.id)))
  }
  function adjust(c:TriggerCard,levels:number[]) {
    if (c.category !== 'buff') return
    const old = item.triggers.find(t=>t.id===c.id)
    if (!old) return add([c])
    if (!levels.length) return remove(new Set([c.id]))
    if (c.classes.length>1 && !old.allowShared) return authorize([c],()=>commit(
      item.triggers.map(v=>v.id===c.id ? {id:c.id,levels,allowShared:true} : v)))
    commit(item.triggers.map(v=>v.id===c.id ? {...v,levels} : v))
  }
  function add(rows:TriggerCard[]) {
    const present = selected()
    const fresh = rows.filter(c=>!present.has(c.id) && c.category==='buff')
    if (!fresh.length) return
    const apply = (approved:boolean) => {
      const next = addTriggers(item.triggers,fresh,approved)
      if (next.length===item.triggers.length) return
      current = fresh.find(c=>approved || c.classes.length<2)
      commit(next)
    }
    const common = fresh.filter(c=>c.classes.length>1)
    if (common.length) authorize(common,()=>apply(true),common.length!==fresh.length ? ()=>apply(false) : undefined)
    else apply(false)
  }
  // This prompt is local to the editor. Do not retain consent through a
  // profile change, and never approve anything outside the original request.
  function ask(heading:string,body:string,approve:string,ok:()=>void,skip? : ()=>void) {
    if (confirm?.open) return
    const base = item
    const origin = document.activeElement
    const d = document.createElement('dialog')
    d.className = 'tr-confirm'
    d.setAttribute('aria-labelledby','tr-headline')
    d.innerHTML = `<h2 id="tr-headline">${heading}</h2>${body}
      <div class="buttons"><button class="primary" data-approve>${approve}</button>
      ${skip ? `<button class="secondary" data-skip>${tr('Только уникальные','Only exclusive')}</button>` : ''}
      <button class="bare" autofocus data-cancel>${tr('Отмена','Cancel')}</button></div>`
    host.append(d)
    confirm = d
    d.onclose = () => { d.remove(); if (confirm===d) confirm=undefined }
    d.onclick = e => {
      const b = (e.target as Element).closest('button')
      if (!b) return
      d.close()
      if (base !== item || !active) return
      if (b.hasAttribute('data-approve')) ok()
      else if (b.hasAttribute('data-skip')) skip?.()
      // The native dialog restores focus before committing. Committing may
      // remove the source (e.g. the batch bar or the final selected rank).
      if (origin instanceof HTMLElement && !origin.getClientRects().length &&
          (!document.activeElement || document.activeElement === document.body))
        (grid.querySelector<HTMLElement>('[tabindex="0"]') ?? input).focus({preventScroll:true})
    }
    d.showModal()
  }
  function authorize(common:TriggerCard[],approve:()=>void,skip?:()=>void) {
    const first = common[0]!
    const label = common.length===1 ? tr('Добавить для всех ','Add for all ') + first.classes.length :
      tr('Добавить для всех','Add for all')
    const rows = common.map(c=>`<div><strong>${esc(title(c))} #${c.id}</strong>
      <p>${esc(c.classes.map(jobName).join(', '))}</p></div>`).join('')
    ask(tr('Общие умения','Shared skills')+' · '+common.length,
      `<p>${tr('Изменения затронут все перечисленные профессии независимо от фильтра.',
        'Changes affect all the listed classes, regardless of the filter.')}</p>
        <div class="tr-impact">${rows}</div>`,label,approve,skip)
  }

  function showSelected() {
    const origin = document.activeElement
    const restore = origin instanceof HTMLElement && list.contains(origin) ? origin.dataset.trPick : undefined
    const selected = item.triggers
    $('[data-tr-count]',host).textContent = String(selected.length)
    $('[data-tr-clear]',host).hidden = !selected.length
    list.innerHTML = selected.map(({id,levels})=>{
      const c = cards.get(id)
      const missing = levels?.filter(n=>!c?.ranks.some(r=>r.level===n))
      if (!c || c.category!=='buff' || missing?.length) {
        const why = missing?.length && c ? tr('Нет уровней: ','Missing ranks: ')+missing.join(', ') : tr('Нет в каталоге','Unavailable')
        return `<button class="tr-missing" data-tr-drop="${id}"
          title="${why} · ${tr('Убрать из набора','Remove from set')}">#${id} · ${tr('Недоступно','Unavailable')}${icon('close')}</button>`
      }
      const amount = (levels ?? c.ranks).length
      const label = title(c) + ' · #' + id + ' · ' + amount + '/' + c.ranks.length + '\n' + c.classes.map(jobName).join(', ')
      return `<button data-tr-pick="${id}" title="${esc(label)}" aria-label="${esc(label)}">
        <img alt="" width="32">${amount !== c.ranks.length ? `<small>${amount}/${c.ranks.length}</small>` : ''}</button>`
    }).join('') || `<p>${tr('Выберите баффы в каталоге.','Choose buffs in the catalogue.')}</p>`
    for (const img of list.querySelectorAll('img')) {
      const c = cards.get(Number(img.parentElement!.dataset.trPick))!
      const v = selected.find(v=>v.id===c.id)
      thumbnail(img,c,c.ranks.find(r=>!v?.levels || v.levels.includes(r.level)) ?? c.ranks[0]!)
    }
    focus(current)
    if (restore) list.querySelector<HTMLElement>('[data-tr-pick="'+restore+'"]')?.focus({preventScroll:true})
    const pick = list.querySelector<HTMLElement>('[aria-pressed=true]')
    if (pick) {
      const top = pick.offsetTop, end = top + pick.offsetHeight - list.clientHeight
      if (top < list.scrollTop) list.scrollTop = top
      else if (end > list.scrollTop) list.scrollTop = end
    }
  }
  list.onclick = e=>{
    const b = (e.target as Element).closest('button')
    if (!b) return
    if (b.dataset.trDrop) remove(new Set([Number(b.dataset.trDrop)]))
    else focus(cards.get(Number(b.dataset.trPick)))
  }
  $('[data-tr-clear]',host).onclick = ()=>ask(tr('Очистить список триггеров?','Clear the trigger list?'),
    `<p>${tr('Будут удалены все настройки триггеров, включая скрытые фильтрами.',
      'This removes all trigger choices including those hidden by filters.')}</p>`,tr('Очистить','Clear'),()=>{
        current = undefined
        commit([])
      })

  function batchStatus() {
    actions.hidden = !batch
    multi.hidden = filter.tab==='native'
    multi.setAttribute('aria-pressed',String(batch))
    multi.innerHTML = (batch?icon('close'):icon('checks')) + (batch ? tr('Отмена','Cancel') : tr('Выбрать','Select'))
    if (!batch) return
    const ids = selected()
    const marked = [...marks]
    const hidden = marks.size-visible.filter(c=>marks.has(c.id)).length
    $('[data-marks]',host).textContent = tr('Выделено: ','Marked: ')+marks.size+
      (hidden ? tr(' · Скрыто: ',' · Hidden: ')+hidden : '')
    $<HTMLButtonElement>('[data-tr-all]',host).disabled = visible.every(c=>marks.has(c.id))
    $<HTMLButtonElement>('[data-tr-none]',host).disabled = !marks.size
    $<HTMLButtonElement>('[data-tr-add]',host).disabled = !marked.some(id=>!ids.has(id))
    $<HTMLButtonElement>('[data-tr-remove]',host).disabled = !marked.some(id=>ids.has(id))
  }
  function refresh(reset = false) {
    const chosen = selected(), ids = new Set(chosen.keys())
    const {tab,jobs,query,flags,kind} = filter
    tree.sync(jobs)
    if (input.value!==query) input.value = query
    const visibleCards = filterTriggers(data.triggers,filter,ids)
    const rebuild = layoutKey !== grid.dataset.mode || !visibleCards.length ||
      visibleCards.length!==visible.length || visibleCards.some((c,i)=>visible[i]!==c)
    layoutKey = grid.dataset.mode!
    visible = visibleCards
    const inScope = (card:TriggerCard) => !jobs.length || jobs.some(k=>inBranch(k,card.classes))
    const counts = {buff:buffs.filter(inScope).length,selected:ids.size,native:native.filter(inScope).length}
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-tr-tab]')) {
      const name = b.dataset.trTab as TriggerTab
      b.setAttribute('aria-pressed',String(name===tab))
      $('small',b).textContent=String(counts[name])
    }
    type.hidden = tab==='native'
    type.value = kind
    const opts = $('.tr-options',host)
    for (const b of opts.querySelectorAll<HTMLButtonElement>('[data-flag]')) {
      b.setAttribute('aria-pressed',String(flags.has(b.dataset.flag!)))
      b.hidden = (tab==='selected' || tab==='native') && ['selected','unselected'].includes(b.dataset.flag!) ||
        tab==='native' && ['shared','unique','seasonal'].includes(b.dataset.flag!)
      b.parentElement!.hidden = [...b.parentElement!.children].every(el=>(el as HTMLElement).hidden)
    }
    $('[data-tr-filters] span',host).textContent = flags.size ? '· '+flags.size : ''
    const hidden = ids.size - visible.filter(c=>ids.has(c.id)).length
    $('.si-status span',host).textContent = tr('Найдено: ','Results: ') + visible.length + coverageHint(jobs) +
      (tab!=='native' && hidden ? tr(' · Скрыто из набора: ',' · Hidden in set: ')+hidden : '')
    batchStatus()
    // Keep card nodes, keyboard focus and already painted art for selection edits.
    // Filters and mode changes replace the result set; a toggle only changes badges.
    if (rebuild) thumbs.clear()
    if (reset && visible.length && (!current || !visible.includes(current))) current = visible[0]
    const scroll = reset ? 0 : grid.scrollTop
    const focused = document.activeElement as HTMLElement | null
    const previous = focused?.closest('[data-tr-id]') as HTMLButtonElement | null
    const index = previous ? Array.prototype.indexOf.call(grid.children,previous) : 0
    const focusKey = previous?.dataset.trId ?? String(current?.id)
    const stop = visible.find(c=>String(c.id)===focusKey) ?? visible[Math.min(index,visible.length-1)]
    if (rebuild) grid.innerHTML = visible.map(c=>{
      const chosenRow = chosen.get(c.id)
      const on = batch ? marks.has(c.id) : !!chosenRow
      const count = chosenRow?.levels?.length ?? c.ranks.length
      const partial = !!chosenRow && count!==c.ranks.length
      const name = title(c)
      const hint = [name+' · #'+c.id, c.classes.map(jobName).join(', '),
        tr('Уровни: ','Levels: ') + (partial ? count+'/' : '') + c.ranks.length].filter(Boolean).join('\n')
      const desc = '#' + c.id + ' · ' + c.ranks.filter(r=>!r.base).length + tr(' ур.',' lv.') +
        (c.ranks.some(r=>r.base) ? ' · +' + c.ranks.filter(r=>r.base).length : '') +
        (c.classes.length ? ' · '+tr('проф. ','classes ')+c.classes.length : '')
      return `<button data-tr-id="${c.id}" title="${esc(hint)}" aria-label="${esc(name)} #${c.id}"
        ${labels.get(name)!>1 ? 'data-duplicate' : ''} tabindex="${stop===c?0:-1}"
        ${tab==='native' ? 'aria-pressed="' + String(current===c) + '"' : 'aria-pressed="' + on + '"'}>
        <span class="si-tile"><img alt="" width="32" height="32">
          ${c.ranks[0]!.variants ? '<span class="tr-ambiguous">?</span>' : ''}
          ${on ? '<i>'+icon('check')+'</i>' : ''}</span>
        ${partial ? `<b>${count}/${c.ranks.length}</b>` : ''}
        <span class="si-caption"><span>${esc(name)}</span><small>${grid.dataset.mode==='list' ? desc : '#'+c.id}</small></span></button>`
    }).join('') || `<div class="si-empty"><p>${tr('Нет подходящих умений','No matching skills')}</p>
      ${jobs.length && query ? `<button class="bare" data-tr-outside>${tr('Искать среди всех профессий','Search all classes')}</button>` : ''}
      <button class="bare" data-tr-reset>${tr('Снять фильтры','Clear filters')}</button></div>`
    for (const [i,c] of visible.entries()) {
      const b = grid.children[i] as HTMLButtonElement
      if (!rebuild) {
        const row = chosen.get(c.id)
        const on = tab==='native' ? current===c : batch ? marks.has(c.id) : !!row
        b.tabIndex = stop===c ? 0 : -1
        if (b.getAttribute('aria-pressed')!==String(on)) {
          b.setAttribute('aria-pressed',String(on))
          const tile = $('.si-tile',b)
          if (on && tab!=='native') tile.insertAdjacentHTML('beforeend','<i>'+icon('check')+'</i>')
          else tile.querySelector('i')?.remove()
        }
        const count = row?.levels?.length ?? c.ranks.length
        const partial = row && count!==c.ranks.length
        const marker = b.querySelector('b')
        if (partial) {
          const badge = marker ?? b.appendChild(document.createElement('b'))
          badge.textContent = count + '/' + c.ranks.length
        } else marker?.remove()
      }
      if (rebuild) thumbnail($<HTMLImageElement>('img',b),c,c.ranks[0]!)
    }
    grid.scrollTop = scroll
    if (previous && stop) grid.querySelector<HTMLButtonElement>('[data-tr-id="'+stop.id+'"]')?.focus({preventScroll:true})
    showSelected()
  }

  function switchTab(tab:TriggerTab) {
    const jobs = filter.jobs
    Object.assign(filter,initialFilter(tab),{jobs})
    batch=false
    marks.clear()
    last=undefined
    refresh(true)
  }
  input.oninput = () => { filter.query=input.value; refresh(true) }
  type.innerHTML = option('',tr('Все типы','All types'),true) +
    ['physical','magic','talent'].map(k=>option(k,k==='talent'?tr('Из талантов','From talents'):
      castNames()[k as 'physical'|'magic'],false)).join('')
  type.onchange = () => { filter.kind=type.value; refresh(true) }
  const filters = $('[data-tr-filters]',host)
  filters.onclick = () => {
    const box = $('.tr-options',host)
    box.hidden = !box.hidden
    filters.setAttribute('aria-expanded',String(!box.hidden))
  }
  for (const b of host.querySelectorAll<HTMLButtonElement>('[data-tr-tab]'))
    b.onclick = ()=>switchTab(b.dataset.trTab as TriggerTab)
  for (const b of host.querySelectorAll<HTMLButtonElement>('[data-layout]')) b.onclick = ()=>mode(b.dataset.layout!)
  function mode(name:string) {
    grid.dataset.mode=name
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-layout]'))
      b.setAttribute('aria-pressed',String(b.dataset.layout===name))
    refresh(true)
  }
  $('.tr-options',host).onclick = e=>{
    const b = (e.target as Element).closest('button')
    if (!b) return
    if (b.hasAttribute('data-tr-reset')) Object.assign(filter,initialFilter(filter.tab))
    else if (b.dataset.flag) {
      filter.flags.delete(b.dataset.exclude!)
      if (!filter.flags.delete(b.dataset.flag)) filter.flags.add(b.dataset.flag)
    }
    refresh(true)
  }

  multi.onclick = ()=> {
    batch = !batch
    marks.clear()
    last=undefined
    refresh()
  }
  $('[data-tr-all]',host).onclick = ()=>{ for (const c of visible) marks.add(c.id); refresh() }
  $('[data-tr-none]',host).onclick = ()=>{ marks.clear(); last=undefined; refresh() }
  $('[data-tr-add]',host).onclick = ()=>add([...marks].map(id=>cards.get(id)!))
  $('[data-tr-remove]',host).onclick = ()=>remove(marks)
  grid.onkeydown = e=>{
    if (batch && (e.ctrlKey || e.metaKey) && e.code==='KeyA') {
      e.preventDefault()
      $('[data-tr-all]',host).click()
      return
    }
    const b = (e.target as Element).closest('[data-tr-id]')
    if (!b) return
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const i = Array.prototype.indexOf.call(grid.children,b)
    const dest = {ArrowLeft:i-1, ArrowRight:i+1,ArrowUp:i-columns,ArrowDown:i+columns,Home:0,End:visible.length-1}[e.key]
    if (dest===undefined) return
    e.preventDefault()
    const node = grid.children[Math.min(visible.length-1,Math.max(0,dest))] as HTMLButtonElement
    ;(b as HTMLButtonElement).tabIndex=-1
    node.tabIndex=0
    node.focus()
    focus(cards.get(Number(node.dataset.trId)))
  }
  grid.onclick = e=>{
    const b = (e.target as Element).closest('button')
    if (!b) return
    if (b.hasAttribute('data-tr-reset')) { Object.assign(filter,initialFilter(filter.tab)); refresh(true); return }
    if (b.hasAttribute('data-tr-outside')) { filter.jobs=[]; refresh(true); return }
    const c = cards.get(Number(b.dataset.trId))
    if (!c) return
    current = c
    if (c.category === 'native') { refresh(); return }
    if (batch || e.shiftKey && last!==undefined) {
      batch = true
      const group = selectionRange(visible.map(r=>r.id),e.shiftKey?last:undefined,c.id)
      const off = marks.has(c.id)
      for (const id of group) if (off) marks.delete(id); else marks.add(id)
      last = c.id
      refresh()
      return
    }
    last=c.id
    if (selected().has(c.id)) remove(new Set([c.id]))
    else {
      if (c.classes.length>1) focus(c)
      add([c])
    }
  }
  mode('grid')
  return {
    isLoading:()=>false,
    sync(next:Outfit) {
      if (item===next) return
      confirm?.close()
      if (item.skillIcons !== next.skillIcons || item.skillIconsEnabled !== next.skillIconsEnabled) {
        edits=replacements(next.skillIcons)
        layoutKey=''
      }
      item=next
      refresh()
    },
    dispose() {
      active=false
      confirm?.close()
      tree.dispose()
      hud.dispose()
      thumbs.clear()
    },
  }
}
