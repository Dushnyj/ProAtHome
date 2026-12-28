import type { Outfit } from '../sets/index.ts'
import type { MessagePreset } from '../system-messages/profiles.ts'
import type { Position } from '../system-messages/reference.ts'
import { icon } from './art.ts'
import { $, notice, option, problem } from './dom.ts'
import { tr } from './i18n.ts'
import { positionName } from './message-labels.ts'
import { example, positions, screenAt, type PreviewRow } from './message-preview.ts'
import { createMessageScene } from './message-scene.ts'

const combat = [2429,110,111,27,1299,6519,2303,2345]
const hunt = [612,29,28,95,96,129,338,1435]
const common = [46,36,42,110,44,95]
const examples = (preset:MessagePreset) => preset === 'combat' ? combat : preset === 'hunt' ? hunt : common
const scenarios = () => [
  { title:tr('Выбранное событие','Selected event'), ids:[] },
  { title:tr('Бой','Combat'), ids:combat },
  { title:tr('Охота','Hunting'), ids:hunt },
  { title:tr('Олимпиада','Olympiad'), ids:[1504,1492,1509,181,36,749,6519,2345,1657] },
  { title:tr('Системный чат','System chat'), ids:common },
]
const sources = () => ({
  current:tr('Сейчас в игре','In game now'), standard:tr('Стандартно','Default'), result:tr('Ваш вариант','Your version'),
})
type Source = keyof ReturnType<typeof sources>

export function stageHtml() {
  return `<section class="pane msg-preview">
    <div class="msg-line msg-head"><h2>${tr('Предпросмотр','Preview')}</h2>
      <div class="msg-modes">${Object.entries(sources()).map(([key,title]) =>
        `<button data-msg-source="${key}" aria-pressed="${key === 'result'}">${title}</button>`).join('')}
        <button id="msg-expand" class="bare" hidden>${icon('expand')}</button></div>
    </div>
    <div class="msg-board">
      <div class="msg-stage">
        <canvas aria-label="${tr('Игровое окно и системный чат','Game window and system chat')}" width="1280" height="720"></canvas>
        <div class="msg-float" hidden></div>
        <div class="msg-map" role="group" aria-label="${tr('Расположение','Position')}" hidden>
          ${positions.map(n => `<button data-anchor="${n}" aria-pressed="false"><span>${positionName(n)}</span></button>`).join('')}
        </div>
      </div>
    </div>
    <div class="msg-line msg-player">
      <button class="bare" id="msg-play"></button>
      <select id="msg-demo" aria-label="${tr('Сценарий','Scenario')}">
        ${scenarios().map((s,i) => option(String(i),s.title,i === 0)).join('')}
      </select>
      <span class="msg-caption"></span>
      <button class="secondary" id="msg-place" aria-pressed="false">${icon('grid')}${tr('Расположение','Position')}</button>
    </div>
  </section>`
}

export function bindStage(root: HTMLElement, item:Outfit, place:(n:Position) => void) {
  const scene = createMessageScene($<HTMLCanvasElement>('canvas',root),item)
  const preview = $('.msg-preview',root), expand = $('#msg-expand',root)
  function sizeLabel() {
    const full = document.fullscreenElement === preview
    expand.title = full ? tr('Свернуть','Exit fullscreen') : tr('На весь экран','Full screen')
    expand.setAttribute('aria-label',expand.title)
    expand.innerHTML = icon(full ? 'close' : 'expand')
  }
  if (document.fullscreenEnabled) {
    expand.hidden = false
    sizeLabel()
    preview.addEventListener('fullscreenchange',sizeLabel)
    expand.onclick = () => {
      const task = document.fullscreenElement === preview ? document.exitFullscreen() : preview.requestFullscreen()
      void task.catch(e=>notice(problem(e),true))
    }
  }
  const map = $('.msg-map',root), caption = $('.msg-caption',root), popup = $('.msg-float',root)
  const demo = $<HTMLSelectElement>('#msg-demo',root)
  const play = $<HTMLButtonElement>('#msg-play',root), pick = $<HTMLButtonElement>('#msg-place',root)
  const sources = [...root.querySelectorAll<HTMLButtonElement>('[data-msg-source]')]
  const choices = [...map.querySelectorAll<HTMLButtonElement>('[data-anchor]')]
  let rows: ReadonlyMap<number,PreviewRow>, selected: PreviewRow
  let source:Source = 'result'
  let preset:MessagePreset | undefined
  let timer:number | undefined
  let animation:Animation | undefined
  const get = (row:PreviewRow) => row[source]

  function show(id:number, history:number[], animate:boolean) {
    animation?.cancel()
    const lines = history.flatMap(key => {
      const row = rows.get(key), value = row && get(row)
      return row && value ? [{ text:example(row.entry,value.chat), color:value.color }] : []
    })
    scene.update(lines)
    const row = rows.get(id)!, value = get(row)
    const screen = value?.screen
    caption.textContent = lines.at(-1)?.text ?? ''
    caption.style.setProperty('--msg-color',value?.color ?? 'var(--soft)')
    caption.title = caption.textContent
    popup.hidden = !screen
    if (!screen) return 1200
    popup.dataset.position = String(screen.position)
    popup.style.color = value.color
    popup.textContent = example(row.entry,screen.text).replaceAll('#','\n')
    const duration = Math.max(1,screen.duration) * 1000
    if (animate) {
      const fade = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : (screen.speed ? 100 : 240)
      animation = popup.animate([{opacity:1,offset:0},{opacity:1,offset:1-fade/duration},{opacity:0,offset:1}],
        {duration,fill:'forwards'})
    }
    return duration + 300
  }

  function playing(on:boolean) {
    clearTimeout(timer)
    timer = undefined
    play.innerHTML = icon(on ? 'pause' : 'play')
    play.title = on ? tr('Остановить','Stop') : tr('Воспроизвести','Play')
    play.setAttribute('aria-label',play.title)
  }
  function display() {
    playing(false)
    const id = selected.entry.id
    show(id,examples(preset!).slice(0,6).filter(n => n !== id).concat(id),false)
    for (const b of sources) {
      b.setAttribute('aria-pressed',String(b.dataset.msgSource === source))
      b.disabled = b.dataset.msgSource === 'current' && !selected.current
    }
    pick.disabled = !(selected.entry.suggestion || selected.entry.native)
    for (const b of choices) b.setAttribute('aria-pressed',String(Number(b.dataset.anchor) === selected.result.screen?.position))
  }
  function mapping(open:boolean) {
    map.hidden = !open
    pick.setAttribute('aria-pressed',String(open))
    if (open) source = 'result'
    display()
    if (open) {
      popup.hidden = true
      const active = choices.find(b=>b.ariaPressed === 'true') ?? choices[0]
      active?.focus({preventScroll:true})
    }
  }
  for (const b of sources) b.onclick = () => {
    source = b.dataset.msgSource as Source
    mapping(false)
  }
  for (const b of choices) b.onclick = () => {
    place(screenAt(Number(b.dataset.anchor)))
    pick.focus({preventScroll:true})
  }
  root.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !map.hidden) { mapping(false); pick.focus() }
  })
  pick.onclick = () => mapping(map.hidden)
  demo.onchange = () => mapping(false)
  play.onclick = () => {
    if (timer !== undefined) { display(); return }
    mapping(false)
    const ids = scenarios()[demo.selectedIndex]!.ids.filter(n => get(rows.get(n)!))
    if (!ids.length) ids.push(selected.entry.id)
    function step(index:number) {
      if (index >= ids.length) { playing(false); return }
      const delay = show(ids[index]!,ids.slice(0,index+1),true)
      timer = window.setTimeout(() => step(index+1),delay)
    }
    playing(true)
    step(0)
  }
  return {
    sync(next:ReadonlyMap<number,PreviewRow>, id:number, edited:boolean, profile:MessagePreset) {
      if (profile !== preset) {
        preset = profile
        demo.selectedIndex = profile === 'standard' ? 0 : scenarios().findIndex(s=>s.ids === examples(profile))
      } else if (id !== selected.entry.id || edited) demo.selectedIndex = 0
      rows = next
      selected = rows.get(id)!
      if (edited || (source === 'current' && !selected.current)) source = 'result'
      mapping(false)
    },
    dispose() {
      clearTimeout(timer)
      animation?.cancel()
      scene.dispose()
    },
  }
}
