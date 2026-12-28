import type { Pixels } from 'utx-engine'
import { readIconPixels } from './icon-import.ts'
import type { SkillIconSettings } from '../skill-icons/settings.ts'
import { sameIconDesign, type IconDesign } from '../skill-icons/design.ts'
import { editArtwork, type DesignSource } from './icon-designer.ts'
import { plainDesign } from './icon-raster.ts'
import type { IconCard, IconCatalogue, IconRank } from './icon-catalogue.ts'
import { castNames, categoryNames, jobName, jobs, title } from './icon-labels.ts'
import { installed, replaceChoice, scope, side, source, type Artwork, type Field } from './icon-choices.ts'
import { fit, paint, pixels, toImage, toText } from './icon-source.ts'
import { hydrateArt } from './skill-art.ts'
import { icon } from './art.ts'
import { $, esc, notice, option, problem } from './dom.ts'
import { tr } from './i18n.ts'

interface DetailContext {
  data: IconCatalogue
  settings: () => SkillIconSettings
  saved: (c:IconCard,r:IconRank,field:Field) => Artwork | undefined
  commit: (next:SkillIconSettings) => void
  pick: () => void
  go: (card:IconCard) => void
  live: boolean
}

const rankGroup = (r:IconRank) => r.base ? Math.floor(r.level / 100) : 0
const button = (cmd:string,text:string,on:boolean,attrs = '') =>
  `<button type="button" data-do="${cmd}" aria-pressed="${on}" ${attrs}>${text}</button>`
const branch = (n:number) => n ? tr('Заточка ','Enchant ') + n : tr('Обычные','Normal')
const on = (yes:boolean) => yes ? 'checked' : ''

export function detailView(el:HTMLElement, ctx:DetailContext) {
  let card:IconCard | undefined
  let field:Field = 'icon'
  let selected = new Set<number>()
  // Only edits requiring consent are previews. Keep the decoded upload for
  // framing adjustments; the set already contains its fitted pixels.
  let pending:Artwork | undefined
  let uploadSource:Pixels | undefined
  let fitMode:'fit'|'crop'|'stretch' = 'fit'
  let smooth = true, expanded = false, serial = 0
  let reading = false

  const activeRows = (c:IconCard) => c.ranks.filter(r => source(r,field) !== null)
  const art = (r:IconRank) => ctx.data.art[source(r,field)!]
  const key = (c:IconCard,r:IconRank) => ctx.saved(c,r,field) ?? source(r,field)
  const target = (c:IconCard) => scope(c,field,selected)

  function invalidateRead() {
    serial++
    reading = false
  }
  function resetPreview() {
    invalidateRead()
    pending = uploadSource = undefined
  }
  function setCard(c:IconCard | undefined,channel:Field = 'icon') {
    card = c
    field = channel
    resetPreview()
    expanded = false
    if (c) {
      // Prefer an existing edit when returning to the set; do not silently
      // overwrite levels that use another image.
      const rows = activeRows(c)
      const first = rows.find(r => ctx.saved(c,r,field)) ?? rows[0]!
      selected = new Set(rows.filter(r => key(c,r) === key(c,first)).map(r => r.level))
    }
    render()
  }

  function rangeControls(c:IconCard) {
    if (c.card !== null) return ''
    const rows = activeRows(c)
    const groups = [...new Set(rows.map(rankGroup))]
    const groupLabel = (n:number) => {
      const extra = c.routeRoles?.[n]
      return extra ? branch(n) + ' · ' + categoryNames()[extra] : branch(n)
    }
    const all = rows.length === selected.size
    const types = [...new Set(rows.map(r => key(c,r)))]
    const chips = groups.map(n => {
      const members = rows.filter(r => rankGroup(r) === n)
      return button('group',groupLabel(n),selected.size === members.length && members.every(r => selected.has(r.level)),`data-route="${n}"`)
    }).join('')
    const ranks = groups.map(n => `<div class="si-level-group"><span>${groupLabel(n)}</span><div>${rows.filter(r =>
      rankGroup(r) === n).map(r => button('rank',n ? '+' + r.level % 100 : String(r.level),selected.has(r.level),
        `title="${tr('Уровень','Level')} ${r.level}" data-level="${r.level}"`)).join('')}</div></div>`).join('')
    return `${c.ranks.some(r => r.panel !== null) ? `<div class="si-switch">
      ${button('main',tr('Основная','Main'),field === 'icon')}${button('panel',tr('На панели','Panel'),field === 'icon_panel')}</div>` : ''}
      ${rows.length > 1 ? `<section class="si-section">
        <h3>${tr('Уровни умения','Skill levels')}<small>${selected.size} / ${rows.length}</small></h3>
        ${types.length > 1 ? `<div class="si-types">${types.map((k,i) => {
          const subset = rows.filter(r => key(c,r) === k)
          return button('art',`<canvas></canvas><small>×${subset.length}</small>`,
            subset.length === selected.size && subset.every(r => selected.has(r.level)),`data-art="${i}" title="${tr('Уровни с этой иконкой','Levels with this icon')}"`)
        }).join('')}</div>` : ''}
        <div class="si-groups">${button('all',tr('Все','All'),all)}${groups.length > 1 ? chips : ''}
        <button data-do="expand" aria-expanded="${expanded}" class="si-more">${tr('Выбрать','Select')} ${icon('next')}</button></div>
        ${expanded ? `<div class="si-ranks">${ranks}</div>` : ''}
      </section>` : ''}`
  }

  function render() {
    const c = card
    if (!c) {
      el.innerHTML = `<p class="si-empty">${tr('Выберите умение или талант','Select a skill or talent')}</p>`
      return
    }
    const ready = hydrateArt(ctx.data,activeRows(c).flatMap(r=>[source(r,field)!,installed(r,field)!]))
    if (ready) {
      const job = ++serial
      el.innerHTML = `<p class="si-empty" role="status">${tr('Загрузка иконок…','Loading icons…')}</p>`
      void ready.then(()=>{
        if (job===serial && el.isConnected) render()
      }).catch(e=>{
        if (job!==serial || !el.isConnected) return
        el.innerHTML = `<p class="si-empty"><button data-do="retry">${tr('Загрузить ещё раз','Retry')}</button></p>`
        notice(problem(e),true)
      })
      return
    }
    const {ranks,owners,shared} = target(c)
    const row = ranks[0] ?? activeRows(c)[0]!
    const saved = ctx.saved(c,row,field)
    const has = ranks.some(r => !!ctx.saved(c,r,field))
    const artwork = pending ?? saved
    const result = artwork ? toImage(artwork.image) : art(row)
    const current = ctx.data.art[installed(row,field)!]
    const different = new Set(ranks.map(r => key(c,r))).size > 1
    const categories = categoryNames(), casts = castNames()
    const labels = [...c.categories.map(k => categories[k] ?? k),...c.casts.map(k => casts[k])]
    const talent = c.card !== null
    const related = ctx.data.cards.filter(v => v.card === null && c.id === v.id && talent ||
      v.card !== null && c.id === v.id && !talent)
    const other = talent ? ctx.data.cards.filter(v => v.card !== null && v.card !== c.card && c.related.includes(v.card)) : []
    const names = owners.length === jobs.length ? tr('Все профессии','All classes') : owners.map(jobName).join(' · ')
    const next = pending ? tr('Предпросмотр','Preview') : saved ? tr('В наборе','In set') :
      installed(row,field) !== source(row,field) ? tr('Исходная','Original') : tr('Без изменений','Unchanged')
    el.innerHTML = `<div class="si-identity">
      <h2>${esc(title(c))}</h2><div><span>ID ${c.id}</span>${talent ? tr('Талант · ','Talent · ') : ''}${labels.join(' · ')}</div>
    </div>
    <div class="si-compare" data-drop>
      <div><div class="si-artbox"><canvas data-old></canvas></div><span>${ctx.live ? tr('Сейчас в игре','In game') : tr('Стандартно','Default')}</span></div>
      ${icon('next')}
      <div><div class="si-artbox" data-next><canvas></canvas></div><span>${next}</span></div>
    </div>
    <button class="si-edit" data-do="edit" ${!ranks.length || different && !pending || !result?.length && !current?.length ? 'disabled' : ''}>
      ${icon('settings')}${tr('Редактировать иконку','Edit icon')}</button>
    <div class="si-tools"><button class="secondary" data-do="upload" ${ranks.length ? '' : 'disabled'} title="PNG, JPEG, WebP">${icon('import')}${tr('Загрузить','Upload')}</button>
      <button class="secondary" data-do="choose" ${ranks.length ? '' : 'disabled'}>${tr('Из каталога','From catalogue')}</button>
      <input type="file" accept="image/png,image/jpeg,image/webp" hidden data-upload>
    </div>
    ${!ctx.data.art[installed(row,field)!]?.length || !result?.length ? `<p class="si-tip">${tr('Иконка недоступна','Artwork unavailable')}</p>` : ''}
    ${different ? `<p class="si-tip">${pending ? tr('Новая иконка заменит разные изображения на выбранных уровнях.',
      'One icon will replace different images on the selected levels.') : tr('На этих уровнях разные иконки. Для редактирования выберите одну из них ниже.',
      'These levels use different icons. Select one below to edit it.')}</p>` : ''}
    ${uploadSource ? `<div class="si-fit">
      <select aria-label="${tr('Размер','Size')}" data-fit>${option('fit',tr('Вписать','Fit'),fitMode==='fit')}${option('crop',tr('Обрезать','Crop'),fitMode==='crop')}${option('stretch',tr('Растянуть','Stretch'),fitMode==='stretch')}</select>
      <label><input type="checkbox" data-smooth ${on(smooth)}>${tr('Сгладить','Smooth')}</label></div>` : ''}
    ${rangeControls(c)}
    ${names || other.length ? `<div class="si-section si-impact"><h3>${shared ? tr('Кого затронет замена','Who is affected') : tr('Профессия','Class')}</h3>
      <p>${esc(names)}</p>${other.length ? `<p>${tr('Также изменится: ','Also changes: ')}${esc(other.map(title).join(', '))}</p>` : ''}
      </div>` : ''}
    ${related.length ? `<div class="si-linked">${related.map(v => `<button class="bare" data-do="related" data-related="${v.card ?? 'skill'}">${talent ? tr('К иконке умения','Go to skill icon') : tr('К иконке таланта','Go to talent icon')}${icon('next')}</button>`).join('')}</div>` : ''}
    <div class="si-decision">
      ${pending ? `<label><input type="checkbox" data-consent>${shared ? tr('Заменить для всех перечисленных','Replace for everyone listed') :
        tr('Заменить разные изображения на выбранных уровнях','Replace different icons on the selected levels')}</label>
        <button class="bare" data-do="discard">${icon('close')}${tr('Убрать предпросмотр','Dismiss preview')}</button>` :
        has ? `<button class="bare" data-do="clear">${icon('reset')}${tr('Убрать замену','Remove replacement')}</button>` : ''}
    </div>`
    paint($('canvas[data-old]',el),current)
    paint($('[data-next] canvas',el),result)
    const keys = [...new Set(activeRows(c).map(r => key(c,r)))]
    el.querySelectorAll<HTMLCanvasElement>('[data-art] canvas').forEach((canvas,i) => {
      const k = keys[i]!
      paint(canvas,typeof k === 'number' ? ctx.data.art[k] : toImage(k!.image))
    })
  }
  function edit(c:IconCard) {
    const job = ++serial
    const row = target(c).ranks[0]!
    const saved = ctx.saved(c,row,field)
    const choices:DesignSource[] = []
    function add(label:string,base:string,recipe?:IconDesign) {
      const next = recipe ?? plainDesign(base)
      if (!choices.some(v => v.design.base === next.base)) choices.push({label,design:next})
    }
    if (pending) add(tr('Новая иконка','New icon'),pending.image,pending.design)
    if (saved) add(tr('Из набора','From set'),saved.image,saved.design)
    const clean = art(row)
    if (clean?.length) add(tr('Исходная','Original'),toText(clean))
    const live = ctx.data.art[installed(row,field)!]
    if (live?.length) add(tr('Сейчас в игре','In game'),toText(live))
    editArtwork(el.parentElement!,title(c),choices,(recipe,rgba) => {
      if (job !== serial || !el.isConnected) return
      replace(pixels(rgba),recipe)
      el.querySelector<HTMLElement>('[data-do=edit]')?.focus({preventScroll:true})
    })
  }
  function applyArtwork(c:IconCard,artwork:Artwork|null,approved=false) {
    const {ranks,shared} = target(c)
    if (!ranks.length) return
    // Selecting the original donor must not create an override or an undo
    // entry. Removing a previous replacement is a real change.
    const first = ranks[0]!
    const base = art(first)
    const original = artwork && !artwork.design && base?.length && toText(base) === artwork.image &&
      ranks.every(r => source(r,field) === source(first,field))
    const replacement = original ? null : artwork
    const same = ranks.every(r => {
      const prior = ctx.saved(c,r,field)
      return prior?.image === replacement?.image && sameIconDesign(prior?.design,replacement?.design)
    })
    const mixed = ranks.some(r => key(c,r) !== key(c,first))
    if (!same && !approved && artwork && (shared || mixed)) {
      pending = artwork
    } else {
      if (!same) ctx.commit(replaceChoice(ctx.settings(),c,field,selected,replacement,approved))
      if (c !== card) return // removing the last edit can navigate to another card
      pending = undefined
    }
    render()
  }
  function resizeUpload(c:IconCard) {
    const rgba = fit(uploadSource!,side(c),fitMode,smooth)
    applyArtwork(c,{image:toText(rgba)})
  }
  function replace(image:Pixels,recipe?:IconDesign) {
    const c = card
    if (!c || !selected.size) return
    resetPreview()
    fitMode = 'fit'
    smooth = true
    try {
      if (image.width !== side(c) || image.height !== side(c)) {
        uploadSource = image
        resizeUpload(c)
      } else applyArtwork(c,{image:toText(image.rgba),...recipe && {design:recipe}})
    } catch (error) {
      resetPreview()
      notice(problem(error),true)
      render()
    }
  }

  async function upload(file:File) {
    const job = ++serial
    reading = true
    try {
      const {width,height,data} = await readIconPixels(file)
      if (job !== serial || !el.isConnected) return
      replace({width,height,rgba:new Uint8Array(data.buffer,data.byteOffset,data.byteLength)})
    } catch (error) {
      if (job === serial && el.isConnected) notice(problem(error),true)
    } finally { if (job === serial) reading = false }
  }

  el.ondragover = e => { e.preventDefault(); if (card) el.classList.add('si-drag') }
  el.ondragleave = e => { if (!el.contains(e.relatedTarget as Node | null)) el.classList.remove('si-drag') }
  el.ondrop = e => {
    e.preventDefault()
    el.classList.remove('si-drag')
    const file = e.dataTransfer?.files[0]
    if (card && selected.size && file && el.querySelector('[data-upload]')) void upload(file)
  }
  el.onchange = e => {
    const input = e.target as HTMLInputElement
    if (input.hasAttribute('data-upload')) {
      if (input.files?.[0]) void upload(input.files[0])
      input.value = ''
      return
    }
    if (!card) return
    try {
      if (input.hasAttribute('data-consent') && input.checked && pending) {
        applyArtwork(card,pending,true)
        el.querySelector<HTMLElement>('[data-do=edit]')?.focus({preventScroll:true})
      } else if (uploadSource && input.matches('[data-fit],[data-smooth]')) {
        if (input.hasAttribute('data-fit')) fitMode = input.value as typeof fitMode
        if (input.hasAttribute('data-smooth')) smooth = input.checked
        resizeUpload(card)
      }
    } catch (error) { notice(problem(error),true); render() }
  }
  el.onclick = e => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('[data-do]')
    const c = card
    if (!btn || !c) return
    const rows = activeRows(c)
    const cmd = btn.dataset.do
    try {
      if (cmd === 'retry') return render()
      if (cmd === 'main' || cmd === 'panel') return setCard(c,cmd === 'main' ? 'icon' : 'icon_panel')
      if (cmd === 'upload') return $<HTMLInputElement>('[data-upload]',el).click()
      if (cmd === 'edit' || cmd === 'choose') {
        invalidateRead()
        return cmd === 'edit' ? edit(c) : ctx.pick()
      }
      if (cmd === 'discard') resetPreview()
      if (cmd === 'related') {
        const to = btn.dataset.related
        const entry = ctx.data.cards.find(v => (to === 'skill' ? v.card === null && v.id === c.id : v.card === Number(to)))
        if (entry) ctx.go(entry)
        return
      }
      if (cmd === 'clear') {
        resetPreview()
        return applyArtwork(c,null)
      }
      if (cmd === 'expand') expanded = !expanded
      if (cmd === 'all') selected = new Set(rows.map(r => r.level))
      if (cmd === 'group') selected = new Set(rows.filter(r => rankGroup(r) === Number(btn.dataset.route)).map(r => r.level))
      if (cmd === 'art') {
        const k = [...new Set(rows.map(r => key(c,r)))][Number(btn.dataset.art)]
        selected = new Set(rows.filter(r => key(c,r) === k).map(r => r.level))
      }
      if (cmd === 'rank') {
        const n = Number(btn.dataset.level)
        if (selected.size === rows.length) selected.clear()
        if (!selected.delete(n)) selected.add(n)
      }
      if (['all','group','art','rank'].includes(cmd!)) resetPreview()
      render()
    } catch (error) { notice(problem(error),true) }
  }
  return { setCard, replace, render, resetPreview, isLoading:() => reading }
}
