import type { Outfit } from '../sets/index.ts'
import {
  markerDefaults, markerLimits, markerParts, markerPresets, parseMarker, standardMarker,
  type MarkerPart, type MarkerSettings, type MarkerSlider,
} from '../marker/settings.ts'
import { palettes } from '../marker/render.ts'
import { markerName, partName, sliderName } from './marker-labels.ts'
import { drawMarker, makeDraft, markerLayers, type MarkerLayers } from './marker-view.ts'
import type { Engine } from './engine.ts'
import { $, notice, problem } from './dom.ts'
import { icon } from './art.ts'
import { tr } from './i18n.ts'

declare const MARKER_FLOOR: string
const sliders = Object.keys(markerLimits) as MarkerSlider[]
const original = () => tr('Стандартно', 'Default')
const reset = () => tr('Вернуть цвет пресета', 'Restore preset color')
const settings = () => tr('Параметры', 'Settings')

function partRow(key: MarkerPart) {
  const title = partName(key)
  return `<div class="marker-part" data-row="${key}">
    <label><input type="checkbox" class="switch" data-marker-part="${key}"><span>${title}</span></label>
    <div class="color">
      <input type="color" data-marker-color="${key}" aria-label="${title}">
      <input type="text" data-marker-hex="${key}" aria-label="${title} HEX" spellcheck="false" maxlength="7">
    </div>
    <button class="bare" data-marker-reset="${key}" title="${reset()}" aria-label="${reset()}: ${title}">${icon('reset')}</button>
  </div>`
}
function slider(key: MarkerSlider) {
  const [min, max] = markerLimits[key]
  return `<div class="field"><label for="marker-${key}">${sliderName(key)}</label>
    <span class="range"><input type="range" id="marker-${key}" min="${min}" max="${max}" data-marker-slider="${key}">
    <output for="marker-${key}"></output></span></div>`
}

export function markerHtml(item: Outfit, connected: boolean) {
  const presets = tr('Вид метки', 'Marker style')
  const sources = [
    ...(connected ? [['live', tr('Сейчас в игре', 'In game now')]] : []),
    ['stock', original()], ['result', tr('Ваш вариант', 'Your version')],
  ]
  return `<div id="marker-editor" data-ready="false">
    <div class="marker-left">
      <section class="pane marker-preview">
        <div class="preview-head"><h2>${tr('Предпросмотр', 'Preview')}</h2>
          <div class="marker-views">${sources.map(([id, name]) =>
            `<button class="bare" data-marker-side="${id}" aria-pressed="${id === 'result'}">${name}</button>`).join('')}</div>
        </div>
        <canvas data-marker-image width="1120" height="544" aria-label="${tr('Метка на земле', 'Ground marker')}"></canvas>
        <div class="timeline">
          <button class="bare" data-marker-play></button>
          <input type="range" min="0" max="100" step="1" data-marker-time aria-label="${tr('Фаза волны', 'Wave phase')}">
          <button class="bare" data-marker-center title="${tr('Вернуть в центр', 'Center marker')}" aria-label="${tr('Вернуть в центр', 'Center marker')}">${icon('reset')}</button>
          <label><input type="checkbox" data-marker-top>${tr('Вид сверху', 'Top view')}</label>
        </div>
      </section>
      <fieldset class="pane fields marker-presets">
        <h2>${presets}</h2><div class="marker-grid" role="radiogroup" aria-label="${presets}">
        ${markerPresets.map(key => `<label class="variant marker-card">
          <input type="radio" name="marker-preset" value="${key}" ${key === item.marker.preset ? 'checked' : ''}>
          <canvas width="208" height="208" aria-hidden="true"></canvas>
          <span>${markerName(key)}</span>${icon('check')}</label>`).join('')}
        </div>
      </fieldset>
    </div>
    <div class="marker-right">
      <fieldset class="pane fields marker-options">
        <div class="marker-header"><h2>${tr('Элементы метки', 'Marker layers')}</h2>
          <button class="bare" data-marker-colors>${icon('reset')}${tr('Цвета пресета', 'Preset colors')}</button>
        </div>
        ${markerParts.map(partRow).join('')}
        <hr><h2>${settings()}</h2>${sliders.map(slider).join('')}
      </fieldset>
    </div>
    <aside class="marker-note">${icon('info')}<div>
      <p>${tr('Модификация не меняет метки, купленные в игровом магазине.',
        'This mod doesn’t change markers purchased in the in-game shop.')}</p>
      <p>${tr('Из-за общих текстур могут измениться и другие эффекты.',
        'Other effects that share these textures may also change.')}</p>
    </div></aside>
  </div>`
}

function range(input: HTMLInputElement, value: number) {
  input.value = String(value)
  const percent = 100 * (value - Number(input.min)) / (Number(input.max) - Number(input.min))
  input.style.setProperty('--pos', percent + '%')
}

type Side = 'live' | 'stock' | 'result'
export function bindMarker(root: HTMLElement, engine: Engine, item: Outfit,
    change: (s: MarkerSettings) => void) {
  const panel = $('#marker-editor', root)
  const q = <T extends HTMLElement = HTMLInputElement>(selector: string) => $<T>(selector, panel)
  const canvas = q<HTMLCanvasElement>('[data-marker-image]')
  const play = q<HTMLButtonElement>('[data-marker-play]'), time = q('[data-marker-time]'), top = q('[data-marker-top]')
  const sides = panel.querySelectorAll<HTMLButtonElement>('[data-marker-side]')
  const ground = new Image()
  ground.src = MARKER_FLOOR
  let value = parseMarker(item.marker)
  let side: Side = 'result', x = .5, y = .5
  let disposed = false, running = !matchMedia('(prefers-reduced-motion: reduce)').matches
  let phase = .2, last = 0, raf = 0
  let stock: MarkerLayers | undefined, live: MarkerLayers | undefined, result: MarkerLayers | undefined
  let draft: ReturnType<typeof makeDraft> | undefined
  let busy = false, revision = 0, complete = -1, timer: number | undefined

  function paint() {
    const layers = side === 'stock' ? stock : side === 'live' ? live : result
    if (disposed || !layers) return
    drawMarker(canvas, layers, phase, ground, top.checked, x, y)
  }
  const observer = new ResizeObserver(() => {
    if (disposed || !canvas.clientWidth || !canvas.clientHeight) return
    // Supersample even on a 1x display. Native 512px plates have details
    // finer than one screen pixel at the game camera's default distance.
    const w = canvas.clientWidth * 2, h = canvas.clientHeight * 2
    if (canvas.width === w && canvas.height === h) return
    canvas.width = w
    canvas.height = h
    paint()
  })
  observer.observe(canvas)
  function select(next: Side) {
    side = next
    for (const b of sides) b.setAttribute('aria-pressed', String(b.dataset.markerSide === side))
    paint()
  }
  function tick(now: number) {
    if (!running || disposed || document.hidden) { last = 0; return }
    if (last) phase = (phase + Math.min(now - last, 80) / 1000) % 50
    last = now
    range(time, Math.round(phase % 1 * 100))
    paint()
    raf = requestAnimationFrame(tick)
  }
  function playback(active: boolean) {
    running = active
    cancelAnimationFrame(raf)
    last = 0
    play.innerHTML = icon(active ? 'pause' : 'play')
    play.title = active ? tr('Пауза', 'Pause') : tr('Воспроизвести', 'Play')
    play.setAttribute('aria-label', play.title)
    play.setAttribute('aria-pressed', String(active))
    if (running && stock && !document.hidden) raf = requestAnimationFrame(tick)
  }
  const visibility = () => playback(running)
  document.addEventListener('visibilitychange', visibility)
  play.onclick = () => playback(!running)
  range(time, phase * 100)
  time.oninput = () => {
    playback(false)
    phase = Math.min(.99999, Number(time.value) / 100)
    range(time, Number(time.value))
    paint()
  }
  top.onchange = paint
  canvas.onclick = event => {
    const box = canvas.getBoundingClientRect()
    x = (event.clientX - box.left) / box.width
    y = (event.clientY - box.top) / box.height
    if (running) phase = 0
    paint()
  }
  q<HTMLButtonElement>('[data-marker-center]').onclick = () => { x = y = .5; paint() }
  for (const b of sides) b.onclick = () => select(b.dataset.markerSide as Side)

  // At most one expensive DXT job in flight and one requested revision.
  // Never publish the old preset if the user moved a slider in the meantime.
  async function finish() {
    if (busy || disposed || !stock || complete === revision) return
    busy = true
    const id = revision
    try {
      const current = await engine.markerPreview(value)
      if (!disposed && id === revision) {
        result = markerLayers(current)
        complete = id
        paint()
        panel.dataset.ready = 'true'
      }
    } catch (e) {
      if (!disposed && id === revision) notice(problem(e), true)
    } finally {
      busy = false
      if (!disposed && id !== revision) void finish()
    }
  }
  function update() {
    if (!stock || !draft) return
    clearTimeout(timer)
    if (standardMarker(value)) {
      result = stock
      complete = revision
      panel.dataset.ready = 'true'
    } else {
      panel.dataset.ready = 'false'
      result = draft(value)
      timer = window.setTimeout(() => { void finish() }, 65)
    }
    paint()
  }
  function sync() {
    for (const key of markerParts) {
      const color = value.colors[key], active = value.visible[key]
      const label = key === 'arrows' && value.preset !== 'standard' ? tr('Символ', 'Symbol') : partName(key)
      q<HTMLElement>('[data-row=' + key + '] label span').textContent = label
      const hex = q('[data-marker-hex=' + key + ']')
      const picker = q('[data-marker-color=' + key + ']')
      picker.setAttribute('aria-label', label)
      hex.setAttribute('aria-label', label + ' HEX')
      q<HTMLButtonElement>('[data-marker-reset=' + key + ']').setAttribute('aria-label', reset() + ': ' + label)
      q('[data-marker-part=' + key + ']').checked = active
      picker.value = color ?? palettes[value.preset][key]
      hex.placeholder = !color && value.preset === 'standard' ? original() : ''
      if (document.activeElement !== hex) hex.value = hex.placeholder ? '' : picker.value.toUpperCase()
      hex.disabled = picker.disabled = !active
      q<HTMLButtonElement>('[data-marker-reset=' + key + ']').disabled = !color
    }
    q<HTMLButtonElement>('[data-marker-colors]').disabled = !markerParts.some(k => value.colors[k])
    for (const key of sliders) {
      const el = q('[data-marker-slider=' + key + ']')
      range(el, value[key])
      el.disabled = (key === 'glow' || key === 'flash') && !value.visible[key]
      q<HTMLOutputElement>('output[for=marker-' + key + ']').value = value[key] + '%'
    }
  }
  function display(next: MarkerSettings) {
    value = parseMarker(next)
    revision++
    q('input[name=marker-preset][value=' + value.preset + ']').checked = true
    sync()
    select('result')
    update()
  }
  function edit(next: MarkerSettings) {
    display(next)
    change(value)
  }
  for (const key of markerPresets) {
    q('input[name=marker-preset][value=' + key + ']').onchange = () => edit({ ...markerDefaults, preset: key })
  }
  const color = (key: MarkerPart, next: string | null) => edit({ ...value, colors: { ...value.colors, [key]: next } })
  for (const key of markerParts) {
    const toggle = q('[data-marker-part=' + key + ']')
    toggle.onchange = () => edit({ ...value, visible: { ...value.visible, [key]: toggle.checked } })
    const picker = q('[data-marker-color=' + key + ']'), hex = q('[data-marker-hex=' + key + ']')
    picker.oninput = () => color(key, picker.value)
    const commit = () => {
      const code = hex.value.trim().replace(/^#/, '').toUpperCase()
      if (!code) color(key, null)
      else if (/^[A-F0-9]{6}$/.test(code)) color(key, '#' + code)
      else notice(tr('Введите цвет в формате #RRGGBB.', 'Enter a color as #RRGGBB.'), true)
      hex.value = value.colors[key] ?? (value.preset === 'standard' ? '' : palettes[value.preset][key])
    }
    hex.onchange = commit
    hex.onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); hex.blur() }
      if (e.key === 'Escape') {
        hex.value = value.colors[key] ?? (value.preset === 'standard' ? '' : palettes[value.preset][key])
        hex.blur()
      }
    }
    q<HTMLButtonElement>('[data-marker-reset=' + key + ']').onclick = () => color(key, null)
  }
  q<HTMLButtonElement>('[data-marker-colors]').onclick = () => edit({ ...value, colors: markerDefaults.colors })
  for (const key of sliders) {
    const input = q('[data-marker-slider=' + key + ']')
    input.oninput = () => edit({ ...value, [key]: Number(input.value) })
  }
  sync()
  playback(running)
  void Promise.all([engine.markerPreview(null), ground.decode()]).then(([original]) => {
    if (disposed) return
    stock = markerLayers(original)
    live = engine.markerInstalled ? markerLayers(engine.markerInstalled) : stock
    draft = makeDraft(stock)
    for (const key of markerPresets) {
      const target = q<HTMLCanvasElement>('.marker-card:has([value=' + key + ']) canvas')
      drawMarker(target, key === 'standard' ? stock : draft({ ...markerDefaults, preset: key }), 0)
    }
    update()
    playback(running)
  }).catch(e => { if (!disposed) notice(problem(e), true) })
  return {
    sync(next: Outfit) {
      display(next.marker)
    },
    dispose() {
      disposed = true
      observer.disconnect()
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', visibility)
    },
  }
}
