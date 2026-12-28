import type { SkillIconSettings } from '../skill-icons/settings.ts'
import { batchGroups, batchIncludes, commitBatch, type BatchRange } from './icon-batch.ts'
import type { IconCard, IconCatalogue } from './icon-catalogue.ts'
import { cardKey, replacements, side, source, type Field } from './icon-choices.ts'
import { editBatchArtwork } from './icon-designer.ts'
import { title } from './icon-labels.ts'
import { thumbnails } from './icon-thumbnails.ts'
import { artLength, hydrateArt } from './skill-art.ts'
import { icon } from './art.ts'
import { $, esc, notice, problem } from './dom.ts'
import { tr } from './i18n.ts'

interface Context {
  settings:() => SkillIconSettings
  save:(next:SkillIconSettings) => void
  leave:() => void
}

/** Selection belongs to the catalogue, not to a filter result. Hidden picks
 * remain listed on the right, and "select all" adds only currently visible IDs. */
export function batchSelection(host:HTMLElement,data:IconCatalogue,ctx:Context) {
  const selected = new Set<IconCard>()
  const panel = $('.si-batch',host)
  const tools = $('.si-batch-tools',host)
  const grid = $('.si-results',host)
  const all = $<HTMLButtonElement>('[data-batch-all]',tools)
  const clear = $<HTMLButtonElement>('[data-batch-clear]',tools)
  const thumbs = thumbnails(data)
  let visible:readonly IconCard[] = []
  let field:Field = 'icon'
  let range:BatchRange = 'all'
  panel.innerHTML = `<div class="sb-head"><h2>${tr('Выбрано','Selected')} <span aria-live="polite"></span></h2>
    <button class="bare" data-batch-exit aria-label="${tr('Отменить выбор','Cancel selection')}">${icon('close')}</button></div>
    <div class="sb-picked"></div>
    <div class="sb-actions">
      <label>${tr('Иконка','Icon')}<select data-batch-field>
        <option value="icon">${tr('Основная','Main')}</option><option value="icon_panel">${tr('На панели','Panel')}</option>
      </select></label>
      <label>${tr('Уровни','Levels')}<select data-batch-range>
        <option value="all">${tr('Все уровни','All levels')}</option><option value="normal">${tr('Обычные','Normal')}</option>
        <option value="enchanted">${tr('Заточка','Enchanted')}</option>
      </select></label>
      <div class="sb-issue" role="status" hidden><span></span>
        <button class="bare" data-remove-missing>${tr('Убрать из выбора','Deselect')}</button></div>
      <button class="primary" data-batch-edit>${icon('settings')}${tr('Оформить выбранные','Edit selection')}</button>
    </div>`
  const list = $('.sb-picked',panel)
  const edit = $<HTMLButtonElement>('[data-batch-edit]',panel)
  const channel = $<HTMLSelectElement>('[data-batch-field]',panel)
  const ranks = $<HTMLSelectElement>('[data-batch-range]',panel)
  const issue = $('.sb-issue',panel)
  const removeMissing = $('[data-remove-missing]',issue)
  function counts() {
    all.disabled = visible.every(c => selected.has(c))
    all.textContent = tr('Выбрать все','Select all') + ' (' + visible.length + ')'
    clear.disabled = selected.size === 0
    $('.sb-head span',panel).textContent = String(selected.size)
    $('[data-batch-count]',tools).textContent = tr('Выбрано: ','Selected: ') + selected.size
  }
  function eligible(c:IconCard,f:Field,r:BatchRange) {
    return c.ranks.some(row => batchIncludes(row,f,r))
  }
  let revision = 0
  const label = edit.innerHTML
  function finishLoading() {
    if (!edit.hasAttribute('aria-busy')) return
    edit.removeAttribute('aria-busy')
    edit.disabled = false
    edit.innerHTML = label
  }
  function render() {
    revision++
    finishLoading()
    counts()
    const cards = [...selected]
    const talents = cards.length > 0 && cards.every(c => c.card !== null)
    channel.parentElement!.hidden = ranks.parentElement!.hidden = talents && field === 'icon' && range === 'all'
    channel.disabled = ranks.disabled = !cards.length
    for (const opt of channel.options) opt.disabled = !cards.every(c => eligible(c,opt.value as Field,'all'))
    for (const opt of ranks.options) opt.disabled = !cards.every(c => eligible(c,field,opt.value as BatchRange))
    const saved = replacements(ctx.settings())
    const mismatch = cards.find(c => !eligible(c,field,range))
    const missing = mismatch ?? cards.find(c => c.ranks.some(row => batchIncludes(row,field,range) &&
      !saved.get(c,row,field) && artLength(data,source(row,field)!) !== side(c)**2*4))
    edit.disabled = !cards.length || !!missing
    issue.hidden = !missing
    if (missing) {
      $('span',issue).textContent = title(missing) + ' · ID ' + missing.id + ': ' + (mismatch ?
        tr('нет иконки для выбранного канала или уровней.','no artwork for the selected channel or levels.') :
        tr('нет исходного изображения.','original artwork unavailable.'))
      removeMissing.onclick = () => { selected.delete(missing); refreshMarks() }
    }
    thumbs.clear()
    list.innerHTML = cards.map(c => {
      const label = title(c)
      return `<div><img width="${side(c)}" height="${side(c)}" alt=""><span>${esc(label)}<small>ID ${c.id}${c.card !== null ? tr(' · Талант',' · Talent') : ''}</small></span>
        <button class="bare" data-remove-card="${cardKey(c)}" aria-label="${tr('Убрать ','Remove ')}${esc(label)} · ID ${c.id}">${icon('close')}</button></div>`
    }).join('') || `<p>${tr('Отметьте иконки в каталоге. При смене фильтра выбор сохранится.',
      'Select icons in the catalogue. Changing filters keeps your selection.')}</p>`
    list.querySelectorAll('img').forEach((img,i) => {
      const c = cards[i]!
      const row = c.ranks.find(r => batchIncludes(r,field,range))
      if (row) thumbs.add(img,saved.get(c,row,field)?.image ?? source(row,field)!)
      else img.hidden = true
    })
  }
  function refreshMarks() {
    const keys = new Set([...selected].map(cardKey))
    for (const el of grid.querySelectorAll<HTMLElement>('[data-entry]'))
      el.setAttribute('aria-pressed',String(keys.has(el.dataset.entry!)))
    render()
  }
  function addAll() {
    for (const c of visible) selected.add(c)
    refreshMarks()
  }
  all.onclick = addAll
  clear.onclick = () => { selected.clear(); refreshMarks() }
  $('[data-batch-exit]',panel).onclick = ctx.leave
  channel.onchange = () => { field = channel.value as Field; render() }
  ranks.onchange = () => { range = ranks.value as BatchRange; render() }
  list.onclick = e => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-remove-card]')
    if (!btn) return
    const cards = [...selected]
    const index = cards.findIndex(c => cardKey(c) === btn.dataset.removeCard)
    if (index < 0) return
    selected.delete(cards[index]!)
    refreshMarks()
    const remaining = list.querySelectorAll<HTMLElement>('button')
    const target = remaining[index] ?? remaining[index-1] ?? $('[data-batch-toggle]',host)
    target.focus()
  }
  edit.onclick = async () => {
    const initial = ctx.settings()
    const job = revision
    const cards = [...selected]
    try {
      if (data.pendingArt?.size) {
        const saved = replacements(initial)
        const keys = new Set<number>()
        for (const card of cards) for (const row of card.ranks) {
          if (batchIncludes(row,field,range) && !saved.get(card,row,field)) keys.add(source(row,field)!)
        }
        const ready = hydrateArt(data,keys)
        if (ready) {
          edit.disabled = true
          edit.setAttribute('aria-busy','true')
          edit.textContent = tr('Загрузка иконок…','Loading icons…')
          await ready
          if (job!==revision || !panel.isConnected || panel.hidden || initial!==ctx.settings()) return
        }
      }
      const groups = batchGroups(data,initial,cards,field,range)
      if (!groups.length) return
      editBatchArtwork(host,{
        groups,
        related:({card}) => card.card === null ? [] : data.cards.filter(c =>
          c.card !== null && c.card !== card.card && card.related.includes(c.card)).map(title),
        save(changes,approved) {
          if (initial !== ctx.settings()) throw new Error(tr('Набор изменился. Откройте оформление заново.',
            'The set has changed. Reopen the designer.'))
          ctx.save(commitBatch(initial,changes,approved))
        },
      })
    } catch (e) {
      if (job===revision && panel.isConnected) notice(problem(e),true)
    } finally {
      if (job===revision) finishLoading()
    }
  }
  return {
    has:(card:IconCard) => selected.has(card),
    firstVisible:() => visible.find(c => selected.has(c)),
    get active() { return !panel.hidden },
    sync(cards:readonly IconCard[]) { visible = cards; render() },
    mark(c:IconCard,btn:HTMLButtonElement) {
      if (!selected.delete(c)) selected.add(c)
      btn.setAttribute('aria-pressed',String(selected.has(c)))
      render()
    },
    addAll,
    setActive(on:boolean) {
      panel.hidden = tools.hidden = !on
      $('.si-detail',host).hidden = $('.si-status',host).hidden = on
      grid.classList.toggle('si-selecting',on)
      const toggle = $('[data-batch-toggle]',host)
      toggle.setAttribute('aria-pressed',String(on))
      toggle.title = on ? tr('Отменить выбор','Cancel selection') : tr('Выбрать несколько иконок','Select multiple icons')
      toggle.setAttribute('aria-label',toggle.title)
      $('span',toggle).textContent = on ? tr('Отмена','Cancel') : tr('Выбрать','Select')
      if (!on) {
        thumbs.clear()
        list.replaceChildren()
        selected.clear()
        field = channel.value = 'icon'
        range = ranks.value = 'all'
      } else render()
    },
    dispose() { revision++; thumbs.clear() },
  }
}
