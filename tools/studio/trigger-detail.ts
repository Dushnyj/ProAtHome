import type { TriggerChoice } from '../../src/triggers/settings.ts'
import type { TriggerCard, TriggerRank } from './icon-catalogue.ts'
import { castNames, jobName, title } from './icon-labels.ts'
import { $, esc, option } from './dom.ts'
import { tr } from './i18n.ts'
import { rangeFor, rankSet, route } from './trigger-selection.ts'

type Context = {
  cards:ReadonlyMap<number,TriggerCard>
  thumbnail:(img:HTMLImageElement,card:TriggerCard,rank:TriggerRank)=>void
  variant:(img:HTMLImageElement,key:number)=>void
  adjust:(card:TriggerCard,levels:number[])=>void
  preview:(id:number,level:number)=>void
  select:(card:TriggerCard)=>void
}

const routeName = (n:number) => n ? tr('Ветка заточки ','Enchant route ') + n : tr('Обычные уровни','Normal levels')
const rankName = (r:TriggerRank) => r.base ? '+' + r.level%100 : String(r.level)
const levelName = (r:TriggerRank) => r.base ? tr('Ветка ','Route ') + route(r) + ' · ' + rankName(r) : tr('Ур. ','Lv. ') + r.level

export function triggerDetail(panel:HTMLElement, ctx:Context) {
  let expanded = false
  let previous:number | undefined
  let preview:number | undefined

  function draw(card:TriggerCard | undefined, choice:TriggerChoice | undefined) {
    // Saving a rank rebuilds this panel. Keep keyboard navigation on the same
    // physical level, not on the document body or the first route's +1.
    const focused = document.activeElement
    const prior = focused instanceof HTMLElement && panel.contains(focused) ? focused : undefined
    const changed = previous !== card?.id
    const keepOwners = !changed && !!panel.querySelector('.tr-owners[open]')
    if (changed) {
      previous = card?.id
      preview = undefined
      expanded = false
      panel.scrollTop = 0
    }
    if (!card) {
      panel.innerHTML = `<p class="tr-note">${tr('Нажмите на бафф, чтобы перенести его в триггеры.',
        'Click a buff to move it to the trigger row.')}</p>`
      return
    }
    const {id,ranks,classes,category} = card
    const native = category === 'native'
    const selected = rankSet(card,choice)
    const active = ranks.find(r=>r.level===preview) ?? ranks.find(r=>selected.has(r.level)) ?? ranks[0]!
    const links = [...new Set([...card.produces,...card.triggeredBy])]
    const branches = [...new Set(ranks.map(route))]
    const ordinary = ranks.filter(r=>!r.base)
    const modes = new Map<string,string>([['all',tr('Все уровни и заточки','All levels and enchants')]])
    if (branches.some(Boolean)) {
      modes.set('ordinary',tr('Только обычные','Normal only'))
      modes.set('enchanted',tr('Только заточенные','Enchanted only'))
      if (branches.length>2) for (const n of branches) if (n) modes.set('route:'+n,routeName(n))
    }
    const scope = [...modes.keys()].find(key=>{
      const levels = rangeFor(card,key)
      return levels.length === selected.size && levels.every(k=>selected.has(k))
    }) ?? 'custom'
    if (scope==='custom' && changed) expanded = true
    modes.set('custom',tr('Вручную','Custom'))
    function groups() {
      return branches.map(n=>{
        const rows = ranks.filter(r=>route(r)===n)
        const count = rows.filter(r=>selected.has(r.level)).length
        return `<div class="tr-levels">
          <button data-tr-group="${n}" aria-pressed="${count === rows.length ? 'true' : count ? 'mixed' : 'false'}">
            ${routeName(n)} <span>${count}/${rows.length}</span></button>
          <div>${rows.map(r=>`<button data-tr-level="${r.level}" aria-pressed="${selected.has(r.level)}"
            aria-label="${levelName(r)}">${rankName(r)}</button>`).join('')}</div></div>`
      }).join('')
    }
    const linksHtml = links.map(key=>{
      const effect = ctx.cards.get(key)
      const type = card.produces.includes(key) ? tr('Связанный эффект','Related effect') : tr('Источник','Source')
      const status = effect?.category === 'native' ? ' · ' + tr('Уже в триггерах','Already a trigger') : ''
      return `<div class="tr-link"><span>${type}${status}</span>
        ${effect ? `<button data-tr-link="${key}" title="${tr('Показать в примере','Show in preview')}">
        <img alt="" width="32">${esc(title(effect))} #${key}</button>` : `<span>${esc(card.linkNames?.[key] ?? 'ID')} #${key}</span>`}</div>`
    }).join('')
    const location = (r:TriggerRank) => native || (choice && selected.has(r.level)) ? tr('Триггеры','Triggers') : tr('Баффы','Buffs')
    const levelCount = selected.size + ' / ' + ranks.length
    const description = [native ? tr('Штатный эффект','Native effect') : castNames()[card.casts[0]!],tr('Уровни: ','Levels: ') + ordinary.length,
      ranks.length > ordinary.length ? tr('Заточки: ','Enchants: ') + (ranks.length-ordinary.length) : ''].filter(Boolean).join(' · ')
    panel.innerHTML = `<div class="tr-summary">
      <img alt="" width="32" data-current>
      <div><h3>${esc(title(card))} <small>#${id}</small></h3><span>${description}</span></div>
      ${native ? `<small>${tr('Без изменений','Read only')}</small>` :
        `<button class="${choice?'bare danger':'secondary'}" data-tr-toggle>${choice ? tr('Убрать','Remove') : tr('Добавить','Add')}</button>`}
    </div>
    ${ranks.length > 1 ? `<div class="tr-choice"><label for="tr-rank">${tr('В примере','Preview')}</label>
      <select id="tr-rank" data-tr-rank>${ranks.map(r=>option(String(r.level),levelName(r),r===active)).join('')}</select>
      <small data-position>${location(active)}</small></div>` : ''}
    ${choice && !native && ranks.length > 1 ? `<div class="tr-choice">
      <label for="tr-range">${tr('Перенести','Move')}</label>
      <select data-tr-range id="tr-range">${[...modes].map(([key,text])=>option(key,text,key===scope)).join('')}</select>
      <button class="bare" data-tr-expand aria-expanded="${expanded}" aria-label="${tr('Выбрать уровни','Choose levels')}">${levelCount}</button>
    </div><div class="tr-ranks" ${expanded?'':'hidden'}>${expanded ? groups() : ''}</div>` : ''}
    <div class="tr-variants" hidden></div>
    ${classes.length ? `<details class="tr-owners"><summary>${native && card.sourceClasses?.length ? tr('По источнику эффекта','By effect source') : tr('Профессии','Classes')} · ${classes.length}
      ${classes.length > 1 ? native ? '' : tr(' · Общее умение',' · Shared skill') : ' · ' + esc(jobName(classes[0]!))}</summary>
      <div>${esc(classes.map(jobName).join(', '))}</div></details>` : ''}
    ${linksHtml}`
    function showArtwork(rank:TriggerRank) {
      ctx.thumbnail($<HTMLImageElement>('[data-current]',panel),card!,rank)
      const box = $('.tr-variants',panel)
      box.hidden = !rank.variants
      if (!rank.variants) return
      box.innerHTML = `<span>${tr('В DAT не указана группа иконки. Варианты в UTX:','No icon group in DAT. UTX variants:')}</span>` +
        rank.variants.map(v=>`<span><img alt="" width="32" height="32">${esc(v.path)}</span>`).join('')
      box.querySelectorAll('img').forEach((img,i)=>ctx.variant(img,rank.variants![i]!.icon))
    }
    showArtwork(active)
    for (const b of panel.querySelectorAll<HTMLButtonElement>('[data-tr-link]')) {
      const link = ctx.cards.get(Number(b.dataset.trLink))!
      ctx.thumbnail($<HTMLImageElement>('img',b),link,link.ranks[0]!)
      b.onclick = ()=>ctx.select(link)
    }
    const toggle = panel.querySelector<HTMLButtonElement>('[data-tr-toggle]')
    if (toggle) toggle.onclick = ()=>ctx.adjust(card,choice ? [] : rangeFor(card,'all'))
    const example = panel.querySelector<HTMLSelectElement>('[data-tr-rank]')
    if (example) example.onchange = () => {
      preview = Number(example.value)
      const rank = ranks.find(r=>r.level===preview)!
      $('[data-position]',panel).textContent = location(rank)
      showArtwork(rank)
      ctx.preview(id,rank.level)
    }
    const range = panel.querySelector<HTMLSelectElement>('[data-tr-range]')
    if (range) {
      const expand = $('[data-tr-expand]',panel)
      const body = $('.tr-ranks',panel)
      function show(on:boolean) {
        expanded = on
        body.hidden = !on
        expand.setAttribute('aria-expanded',String(on))
        if (on) body.innerHTML = groups()
      }
      expand.onclick = () => show(!expanded)
      range.onchange = () => {
        if (range.value==='custom') { show(true); return }
        expanded = false
        const levels = rangeFor(card,range.value)
        preview = levels[0]
        ctx.adjust(card,levels)
      }
      body.onclick = e => {
        const b = (e.target as Element).closest('button')
        if (!b) return
        const members = b.dataset.trGroup !== undefined ? rangeFor(card,'route:'+b.dataset.trGroup) : [Number(b.dataset.trLevel)]
        const next = new Set(selected)
        const remove = members.every(k=>next.has(k))
        for (const k of members) if (remove) next.delete(k); else next.add(k)
        preview = members[0]
        ctx.adjust(card,[...next])
      }
    }
    const owners = panel.querySelector<HTMLDetailsElement>('.tr-owners')
    if (owners) owners.open = keepOwners
    if (prior) {
      const key = ['data-tr-level','data-tr-group','data-tr-range','data-tr-rank','data-tr-toggle','data-tr-link']
        .find(k=>prior.hasAttribute(k))
      const selector = key ? '['+key+'="'+prior.getAttribute(key)+'"]' : 'summary'
      const node = panel.querySelector<HTMLElement>(selector) ?? toggle
      node?.focus({preventScroll:true})
    }
    return active.level
  }
  return draw
}
