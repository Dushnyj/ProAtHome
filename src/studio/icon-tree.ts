import type { Profession } from '../skills/professions.ts'
import { icon } from './art.ts'
import { $, esc } from './dom.ts'
import { tr } from './i18n.ts'
import { graph, races } from './icon-labels.ts'
import { inBranch, raceKey, visibleTrees, type Race } from './icon-branches.ts'

declare const CLASS_PORTRAITS_JSON: string
const portraits: Record<string, string> = JSON.parse(CLASS_PORTRAITS_JSON)
const all = () => tr('Все профессии','All classes')
export const coverageHint = (keys:readonly string[]) => keys.some(key=>graph.get(key)?.wiki === null)
  ? tr(' · Дерево изучения неполное',' · Partial skill tree') : ''
const raceList = () => Object.keys(races()) as Race[]
const caption = (key:string) => {
  const p = graph.get(key)
  if (p) return (p.tier === 3 ? '' : tr('Ветка: ','Branch: ')) + p.name
  return races()[key.slice(5) as Race] ?? all()
}

function portrait(key:string) {
  return `<span class="si-portrait" aria-hidden="true">
    <img class="game-pixel" width="32" height="32" alt="" src="${portraits[key]}"></span>`
}

function familyTitle(root:Profession) {
  if (root.race === 'kamael') return root.name.startsWith('Male') ? tr('Мужчины','Male') : tr('Женщины','Female')
  return root.name.endsWith('Mystic') ? tr('Маги','Mages') : tr('Воины','Warriors')
}

function forest(race:Race, query:string, selected:ReadonlySet<string>, counts?:ReadonlyMap<string,number>) {
  const paths = new Set([...selected].flatMap(k=>graph.get(k) ? graph.paths(k).flat() : []))
  const tiers = [tr('Начальный класс','Starting class'),tr('1-я профессия','1st class'),
    tr('2-я профессия','2nd class'),tr('3-я профессия','3rd class')]
  function node(p:Profession) {
    const route = graph.paths(p.key).map(path => path.map(k => graph.get(k)!.name).join(' → ')).join('\n')
    const hint = (p.tier === 3 ? route : tr('Вся ветка: ','Entire branch: ') + route) + coverageHint([p.key])
    return `<button type="button" class="si-node${paths.has(p.key) ? ' on-route' : ''}" data-job="${p.key}"
        data-tier="${p.tier}" aria-pressed="${selected.has(p.key)}" title="${esc(hint)}">
      ${portrait(p.key)}
      <span class="si-node-text"><strong>${esc(p.name)}</strong>
        <small>${tiers[p.tier]}${counts ? ' · ' + (counts.get(p.key) ?? 0) :
          p.tier ? '<span> · ' + tr(p.minLevel + ' ур.','Lv. ' + p.minLevel) + '</span>' : ''}</small>
      </span>
      <span class="si-watermark" aria-hidden="true">${portrait(p.key)}</span>
    </button>`
  }
  return visibleTrees(race,query).map(({root,branches}) => {
    const cool = root.name.endsWith('Mystic') || root.name.startsWith('Female')
    const title = (query ? races()[root.race] + ' · ' : '') + familyTitle(root)
    return `<section class="si-family ${cool ? 'si-cool' : 'si-warm'}" aria-label="${esc(root.name)}">
      <div class="si-origin">${node(root)}<h3>${esc(title)}</h3></div>
      ${branches.map(({first,pairs}) => `<div class="si-branch">
        ${node(first)}
        <div class="si-leaves">${pairs.map(({second,third}) =>
          `<div class="si-leaf">${node(second)}${node(third)}</div>`
        ).join('')}</div>
      </div>`).join('')}
    </section>`
  }).join('') || `<p class="si-empty">${tr('Профессия не найдена','No matching classes')}</p>`
}

function classTreeHtml(multi:boolean) {
  const find = tr('Найти профессию','Find a class')
  return `<div class="si-class-window">
    <div class="si-tree-tools">
      <h2 id="si-tree-title">${tr('Выбор профессии','Choose a class')}</h2>
      <label class="si-search">${icon('search')}
        <input type="search" data-find="job" placeholder="${find}" aria-label="${find}" autocomplete="off"></label>
      <button class="secondary si-all" data-job="">${all()}</button>
      <button class="bare si-tree-close" aria-label="${tr('Закрыть','Close')}">${icon('close')}</button>
    </div>
    <div class="si-race-bar">
      <div class="si-races" role="group" aria-label="${tr('Раса','Race')}">
        ${raceList().map(r => `<button data-race="${r}">${races()[r]}</button>`).join('')}
      </div>
      <button class="bare si-race-pick">${tr('Выбрать всю расу','Select whole race')}${icon('next')}</button>
    </div>
    <div class="si-professions"></div>
    ${multi ? `<div class="si-job-actions"><span aria-live="polite"></span>
      <button class="primary si-apply-jobs">${tr('Применить фильтр','Apply filter')}</button></div>` : ''}
  </div>`
}

export const classTreeButton = () => `<div class="si-job-filter">
  <button class="secondary si-tree-open" aria-haspopup="dialog" aria-expanded="false">
    ${icon('branches')}<span>${all()}</span>${icon('next')}
  </button>
  <button class="bare si-job-clear" aria-label="${tr('Снять фильтр профессии','Clear class filter')}" hidden>${icon('close')}</button>
</div>`

export function bindClassTree(host:HTMLElement, change:(key:string) => void) {
  const picker = classPicker(host,keys => change(keys[0] ?? ''))
  return {...picker,sync:(key:string)=>picker.sync(key ? [key] : [])}
}

export function bindClassFilters(host:HTMLElement, change:(keys:string[]) => void, rows:()=>readonly {classes:readonly string[]}[]) {
  return classPicker(host,change,() => {
    const cards = rows()
    return new Map(graph.all.map(p => [p.key,cards.filter(r=>inBranch(p.key,r.classes)).length]))
  })
}

function classPicker(host:HTMLElement, change:(keys:string[])=>void, countRows?:()=>ReadonlyMap<string,number>) {
  const opener = $('.si-tree-open',host)
  const clear = $('.si-job-clear',host)
  let selected:readonly string[] = []
  let active:HTMLDialogElement | undefined

  function sync(keys:readonly string[]) {
    if (selected.length === keys.length && selected.every((k,i)=>keys[i]===k)) return
    selected = keys
    const key = keys[0] ?? ''
    clear.hidden = !key
    opener.title = keys.map(caption).join(', ') + coverageHint(keys)
    opener.innerHTML = (keys.length===1 && graph.get(key) ? portrait(key) : icon('branches')) +
      `<span>${keys.length > 1 ? tr('Профессии','Classes') + ' · ' + keys.length : esc(caption(key))}</span>` + icon('next')
  }

  function open() {
    if (active?.open) return
    active?.remove()
    const counts = countRows?.()
    const draft = new Set(selected)
    const key = selected[0] ?? ''
    let race:Race = graph.get(key)?.race ?? raceList().find(r => raceKey(r) === key) ?? 'human'
    const panel = document.createElement('dialog')
    panel.className = 'si-classes'
    panel.setAttribute('aria-labelledby','si-tree-title')
    panel.innerHTML = classTreeHtml(!!counts)
    const list = $('.si-professions',panel)
    const input = $<HTMLInputElement>('[data-find=job]',panel)
    const tabs = [...panel.querySelectorAll<HTMLButtonElement>('[data-race]')]
    const raceButton = $<HTMLButtonElement>('.si-race-pick',panel)

    function updateSelection() {
      if (!counts) return
      const current = [...draft].map(caption)
      const captionList = $('.si-job-actions span',panel)
      captionList.textContent = current.join(', ') || all()
      captionList.title = current.join(', ')
      raceButton.setAttribute('aria-pressed',String(draft.has(raceKey(race))))
    }

    function draw() {
      const query = input.value.trim()
      for (const btn of tabs) btn.setAttribute('aria-pressed',String(!query && race === btn.dataset.race))
      raceButton.disabled = !!query
      list.innerHTML = forest(race,query,draft,counts)
      updateSelection()
      list.scrollTop = 0
    }

    function choose(key:string) {
      if (counts && key) {
        if (draft.has(key)) draft.delete(key)
        else draft.add(key)
        // Keep focus and scroll position while editing the draft.
        const path = new Set([...draft].flatMap(k=>graph.get(k) ? graph.paths(k).flat() : []))
        for (const b of list.querySelectorAll<HTMLButtonElement>('.si-node')) {
          b.setAttribute('aria-pressed',String(draft.has(b.dataset.job!)))
          b.classList.toggle('on-route',path.has(b.dataset.job!))
        }
        updateSelection()
        return
      }
      panel.close()
      if ((!counts && key !== selected[0]) || (counts && selected.length)) change(key ? [key] : [])
    }
    function browse(tab:HTMLButtonElement) {
      race = tab.dataset.race as Race
      input.value = ''
      draw()
      tab.scrollIntoView({block:'nearest',inline:'nearest'})
    }

    panel.onclick = e => {
      const target = e.target as Element
      if (target === panel) { panel.close(); return }
      const btn = target.closest('button')
      if (!btn) return
      if (btn.classList.contains('si-apply-jobs')) {
        panel.close()
        change([...draft])
      } else if (btn.dataset.job !== undefined) choose(btn.dataset.job)
      else if (btn.dataset.race) browse(btn)
      else if (btn === raceButton) choose(raceKey(race))
      else if (btn.classList.contains('si-tree-close')) panel.close()
    }
    panel.onkeydown = e => {
      if (e.key === 'Escape' && input.value) {
        e.preventDefault()
        input.value = ''
        draw()
        input.focus()
        return
      }
      const i = tabs.indexOf(e.target as HTMLButtonElement)
      if (i < 0) return
      const next = {ArrowLeft:(i + tabs.length - 1) % tabs.length,ArrowRight:(i + 1) % tabs.length,
        Home:0,End:tabs.length - 1}[e.key]
      if (next === undefined) return
      e.preventDefault()
      tabs[next]!.focus()
      browse(tabs[next]!)
    }
    input.oninput = draw
    input.onkeydown = e => {
      if (e.key !== 'Enter' || e.isComposing || !input.value.trim()) return
      // Closing returns focus to the opener before the browser dispatches
      // keypress. Do not let the same Enter reopen the picker.
      e.preventDefault()
      const exact = [...list.querySelectorAll<HTMLButtonElement>('.si-node')].find(
        b => graph.get(b.dataset.job!)!.name.toLowerCase() === input.value.trim().toLowerCase())
      const leaves = new Set([...list.querySelectorAll<HTMLButtonElement>('[data-tier="3"]')].map(b => b.dataset.job!))
      if (exact) choose(exact.dataset.job!)
      else if (leaves.size === 1) choose([...leaves][0]!)
    }
    panel.onclose = () => {
      panel.remove()
      if (active === panel) {
        active = undefined
        opener.setAttribute('aria-expanded','false')
      }
    }
    active = panel
    document.body.append(panel)
    draw()
    opener.setAttribute('aria-expanded','true')
    const tab = tabs.find(btn => btn.dataset.race === race)!
    if (matchMedia('(pointer:coarse)').matches) tab.autofocus = true
    panel.showModal()
    const current = list.querySelector<HTMLButtonElement>('[aria-pressed=true]')
    tab.scrollIntoView({block:'nearest',inline:'nearest'})
    if (current) current.scrollIntoView({block:'nearest'})
  }

  opener.onclick = open
  clear.onclick = () => { change([]); opener.focus({preventScroll:true}) }
  return {
    sync, label:caption,
    dispose() {
      active?.close()
      active?.remove()
      active = undefined
    },
  }
}
