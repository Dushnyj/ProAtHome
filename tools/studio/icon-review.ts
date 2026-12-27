import { sameIconDesign, type IconDesign } from '../../src/skill-icons/design.ts'
import type { BatchGroup } from './icon-batch.ts'
import { side, type Artwork } from './icon-choices.ts'
import { jobName, jobs, title } from './icon-labels.ts'
import { plainDesign, prepareArtwork } from './icon-raster.ts'
import { paint, toImage, toText } from './icon-source.ts'
import { $, esc, problem } from './dom.ts'
import { icon } from './art.ts'
import { tr } from './i18n.ts'

type Change = {group:BatchGroup; artwork:Artwork}
export interface BatchReview {
  groups:readonly BatchGroup[]
  related:(group:BatchGroup) => string[]
  save:(changes:readonly Change[],approved:boolean) => void
}

function description(group:BatchGroup) {
  if (group.card.card !== null) return tr('Талант','Talent')
  const count = group.levels.size
  if (count === 1) return tr('Ур. ','Lv. ') + [...group.levels][0]
  if (count !== group.card.ranks.length) {
    const members = group.card.ranks.filter(r => group.levels.has(r.level))
    if (members.every(r => !!r.base)) return tr('Заточка: ','Enchant: ') + count
    if (members.every(r => !r.base)) return tr('Обычные: ','Normal: ') + count
  }
  return tr('Уровней: ','Levels: ') + count
}

/** Render from each group's recipe, not from the focused thumbnail. Yield between
 * chunks on large selections; only a complete, current pass can be saved. */
export function batchReview(modal:HTMLDialogElement,batch:BatchReview,select:(group:BatchGroup)=>void) {
  const { groups } = batch
  const done = $<HTMLButtonElement>('[data-done]',modal)
  const review = document.createElement('section')
  review.className = 'sd-review'
  review.innerHTML = `<h3>${tr('До и после','Before and after')}</h3>
    <div class="sd-list">${groups.map((g,i) => `<button data-batch-row="${i}" aria-pressed="${i===0}">
        <canvas width="${side(g.card)}" height="${side(g.card)}" data-before></canvas>${icon('next')}<canvas width="${side(g.card)}" height="${side(g.card)}" data-after></canvas>
      <span>${esc(title(g.card))}<small>ID ${g.card.id} · ${description(g)}</small></span></button>`).join('')}</div>
    <div class="sd-owners"></div>`
  $('.sd-body',modal).append(review)
  const status = $('.sd-review-status',modal)
  const shared = groups.some(g => g.shared)
  status.innerHTML = `<span role="status"></span>${shared ? `<label><input type="checkbox" data-batch-consent>
    ${tr('Изменить общие иконки для всех связанных профессий и талантов',
      'Change shared icons for all linked classes and talents')}</label>` : ''}`
  const consent = status.querySelector<HTMLInputElement>('[data-batch-consent]')
  const message = $('span',status)
  const rows = [...review.querySelectorAll<HTMLButtonElement>('[data-batch-row]')]
  let active = 0
  let frame = 0
  let ready = false
  let changes:Change[] = []
  function sync() {
    done.disabled = !ready || !changes.length || !!consent && !consent.checked
  }
  if (consent) consent.onchange = sync
  function focus(index:number) {
    rows[active]!.setAttribute('aria-pressed','false')
    active = index
    rows[active]!.setAttribute('aria-pressed','true')
    const g = groups[index]!
    const more = batch.related(g)
    const names = g.owners.length === jobs.length ? tr('Все профессии','All classes') : g.owners.map(jobName).join(' · ')
    const info = $('.sd-owners',review)
    info.hidden = !names && !more.length
    info.textContent = [names,more.length ? tr('Также изменится: ','Also changes: ') + more.join(', ') : ''].filter(Boolean).join('\n')
    paint($('[data-original]',modal),toImage(g.before))
  }
  focus(0)
  const canvases = rows.map((row,i) => {
    row.onclick = () => { focus(i); select(groups[i]!) }
    return {before:$<HTMLCanvasElement>('[data-before]',row),after:$<HTMLCanvasElement>('[data-after]',row)}
  })
  const outputs = new Map<number,Uint8Array>()
  const visible = new Set<number>()
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const i = Number((entry.target as HTMLElement).dataset.batchRow)
      if (!entry.isIntersecting) { visible.delete(i); continue }
      visible.add(i)
      const bytes = toImage(groups[i]!.before)
      paint(canvases[i]!.before,bytes)
      paint(canvases[i]!.after,outputs.get(i) ?? bytes)
    }
  },{root:$('.sd-list',review),rootMargin:'100px'})
  rows.forEach(row => observer.observe(row))
  function error(text:string) {
    message.textContent = text
    message.classList.add('amber')
    ready = false
    sync()
  }
  function update(patch:Partial<Omit<IconDesign,'base'>>) {
    cancelAnimationFrame(frame)
    changes = []
    outputs.clear()
    ready = false
    sync()
    message.classList.remove('amber')
    const empty = !Object.keys(patch).length
    message.textContent = empty ? tr('Выберите слои для замены','Choose layers to change') : tr('Предпросмотр…','Previewing…')
    let invalid = ''
    // Keep the visible tiles responsive even at the bottom of a large list.
    // Commit order must still be independent of which tiles were on screen.
    const order = [...visible]
    for (const i of groups.keys()) if (!visible.has(i)) order.push(i)
    const pending:Change[] = []
    let cursor = 0
    function render() {
      if (!modal.open) return
      const start = performance.now()
      try {
        while (cursor < order.length) {
          const i = order[cursor++]!
          const group = groups[i]!
          const design = {...group.design,...patch}
          let output:Uint8Array|undefined
          let fits = true
          if (!empty && !sameIconDesign(group.design,design)) {
            const result = prepareArtwork(design).render(design)
            output = result.rgba
            fits = result.fits
            if (!fits && !invalid) invalid = title(group.card) + ' · ID ' + group.card.id
            const image = toText(output)
            if (image !== group.before || !sameIconDesign(group.design,plainDesign(group.design.base)))
              pending[i] = {group,artwork:{image,design}}
            outputs.set(i,output)
          }
          if (visible.has(i)) paint(canvases[i]!.after,output ?? toImage(group.before))
          rows[i]!.classList.toggle('sd-invalid',!fits)
          if (cursor < order.length && performance.now()-start > 7) {
            frame = requestAnimationFrame(render)
            return
          }
        }
        if (invalid) return error(tr('Не помещается текст: ','Label does not fit: ') + invalid)
        changes = pending.filter(Boolean)
        if (!empty) message.textContent = changes.length ? tr('К изменению: ','To change: ') + changes.length :
          tr('Нет изменений','No changes')
        ready = true
        sync()
      } catch (e) { error(problem(e)) }
    }
    frame = requestAnimationFrame(render)
  }
  done.onclick = () => {
    if (done.disabled) return
    try {
      batch.save(changes,consent?.checked ?? false)
      modal.close()
    } catch (e) { error(problem(e)) }
  }
  return {update,dispose() { cancelAnimationFrame(frame); observer.disconnect() }}
}
