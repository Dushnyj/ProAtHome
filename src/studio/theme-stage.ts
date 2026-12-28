import { viewport } from './scene-layout.ts'
import { highlightBank, panelContent, sampleStates, trackFile } from './highlight-panel.ts'
import { highlightProfile } from '../highlight/profile.ts'
import { studioTracks } from '../highlight/settings.ts'
import type { Outfit } from '../sets/index.ts'
import type { ThemeSettings } from '../theme/settings.ts'
import type { ThemeFile } from '../theme/materials.ts'
import { demoPreview } from '../cooldown/render.ts'
import { demoTarget } from '../targets/index.ts'
import { additional, drawScene, prepareScene, scenes, type ExtraScene, type Scene, type Hit, type SceneOptions } from './theme-scenes.ts'
import { previewTextures, tile, type Side } from './theme-textures.ts'
import { icon } from './art.ts'
import { $, esc, notice, option, problem } from './dom.ts'
import { tr } from './i18n.ts'
import type { Engine } from './engine.ts'

import { skyCity } from './theme-sky.ts'
import { effectSheets } from './trigger-hud-art.ts'
import { themeEffects } from './trigger-hud-model.ts'
import { loadIcons } from './icon-source.ts'
import type { Client } from './client.ts'
const sceneName = (s: Scene) => ({
  overview: tr('Общий вид', 'Overview'), windows: tr('Окна', 'Windows'),
  shortcuts: tr('Панели', 'Shortcuts'), inventory: tr('Инвентарь', 'Inventory'),
  controls: tr('Кнопки', 'Controls'), radar: tr('Радар', 'Radar'), hud: tr('Персонаж', 'Character'),
  community: tr('Сообщество (Alt+B)', 'Community (Alt+B)'), services: tr('Сервисы', 'Services'),
  achievements: tr('Достижения', 'Achievements'), exchange: tr('Всемирная торговля', 'World exchange'),
  olympiad: tr('Олимпиада', 'Olympiad'), abilities: tr('Способности', 'Abilities'),
  special: tr('Выбор награды и рейтинг', 'Reward selection & rankings'), signs: tr('Семь печатей', 'Seven Signs'),
  tooltips: tr('Подсказки', 'Tooltips'), npc: tr('Диалоги NPC', 'NPC dialogs'),
  options: tr('Настройки игры', 'Game settings'), character: tr('Характеристики', 'Character stats'),
  macros: tr('Макросы', 'Macros'), enchant: tr('Заточка', 'Enchanting'),
  augmentation: tr('Аугментация и атрибуты', 'Augmentation & attributes'), crafting: tr('Создание и рецепты', 'Crafting & recipes'),
  world: tr('Карта мира', 'World map'), rewards: tr('Уведомления и награды', 'Notifications & rewards'),
  extraPanels: tr('Доп. панели', 'Extra shortcuts'), flightBars: tr('Панели полёта', 'Flight controls'),
  mail: tr('Почта', 'Mail'), trade: tr('Торговля', 'Trading'), warehouse: tr('Склад', 'Warehouse'),
})[s]

function moreWindows() {
  const section = (name: string, ids: ExtraScene[]) => `<optgroup label="${esc(name)}">
    ${ids.map(id => option(id, sceneName(id), false)).join('')}</optgroup>`
  return `<select data-stage="window" aria-label="${tr('Другие окна игры', 'More game windows')}">
    ${option('', tr('Другие окна', 'More windows'), true, true)}
    ${section('Scryde', ['community', 'services', 'achievements', 'exchange', 'olympiad', 'abilities', 'special', 'signs'])}
    ${section(tr('Интерфейс', 'Interface'), ['tooltips', 'npc', 'options', 'character', 'macros'])}
    ${section(tr('Предметы и умения', 'Items and skills'), ['enchant', 'augmentation', 'crafting'])}
    ${section(tr('Обмен', 'Commerce'), ['mail', 'trade', 'warehouse'])}
    ${section(tr('Игровой мир', 'Game world'), ['world', 'rewards', 'extraPanels', 'flightBars'])}
  </select>`
}

const initial: Scene = 'overview'
const tool = (id: string, label: string, glyph: Parameters<typeof icon>[0]) =>
  `<button type="button" class="bare" data-stage="${id}" title="${label}" aria-label="${label}">${icon(glyph)}</button>`

export function stageHtml(connected: boolean, single?: ThemeFile, samples: string[] = []) {
  const prior = single ? tr('В файле', 'In file') : samples.length
    ? tr('Игра + образцы', 'Game + samples') : tr('Сейчас в игре', 'In game now')
  const hint = samples.length ? tr('Вместо недоступных файлов показаны образцы: ', 'Using samples for missing files: ') +
    samples.join(', ') : prior
  const stock = tr('Стандартно', 'Default')
  const split = tr('Сравнить', 'Compare')
  const hold = tr('Удерживайте пробел для сравнения', 'Hold Space to compare')
  const direction = tr('Вертикально', 'Vertical')
  return `<section class="pane theme-stage">
    <div class="stage-head">
      <h2 aria-live="polite" aria-atomic="true">${tr('Предпросмотр', 'Preview')}</h2>
      <div class="stage-panel" hidden>
        <label><input type="checkbox" aria-label="${direction}" data-stage="vertical"> <span>${direction}</span></label>
        <label><span class="row-count">${tr('Рядов', 'Rows')}</span> <select data-stage="rows" aria-label="${tr('Рядов', 'Rows')}">${[1, 2, 3, 4, 5].map(n => option(String(n), String(n), n === 5)).join('')}</select></label>
      </div>
      ${tool('play', tr('Воспроизвести анимацию кнопок', 'Play button animations'), 'play')}
      <select data-stage="scale" aria-label="${tr('Масштаб', 'Scale')}">
        <option value="fit">${tr('Вписать', 'Fit')}</option>
        <option value="1">1:1</option><option value="2">2×</option>
      </select>
      ${tool('reset', tr('Вернуть окна на место', 'Reset layout'), 'reset')}
      ${tool('full', tr('На весь экран', 'Full screen'), 'expand')}
    </div>
    <div class="scene-list"><div class="scene-tabs">${scenes.map(s =>
      `<button type="button" data-scene="${s}" aria-pressed="${s === initial}">${sceneName(s)}</button>`).join('')}</div>
      ${moreWindows()}
    </div>
    <div class="stage-view"><div class="stage-picture">
      <canvas width="900" height="550" tabindex="0" data-stage="image" aria-label="${hold}"></canvas>
      <div class="stage-split" hidden tabindex="0" role="slider" aria-label="${split}" aria-valuenow="50"
        aria-valuemin="0" aria-valuemax="100"><span>‹ ›</span></div>
    </div></div>
    <div class="stage-footer">
      <div class="stage-compare" title="${hold}">
        ${connected ? `<button data-side="live" title="${esc(hint)}" aria-label="${esc(hint)}">${prior}</button>` : ''}
        <button data-side="stock">${stock}</button>
        <button data-side="result">${tr('Ваш вариант', 'Your version')}</button>
        <button data-side="split" title="${split}" aria-label="${split}">${icon('expand')}<span>${split}</span></button>
      </div>
    </div></section>`
}

function targetIcon(pixels: Uint8Array) {
  const c = document.createElement('canvas')
  c.width = c.height = 16
  c.getContext('2d')!.drawImage(tile(pixels, 32, 32), 1, 1, 16, 16, 0, 0, 16, 16)
  return c
}

async function extraTextures(engine: Engine, item: Outfit, extras: Map<string, HTMLCanvasElement>) {
  const frame = 169
  const [liveTarget, target, liveCooldown, cooldown] = await Promise.all([
    engine.currentIndicators(), engine.targetImages(item.targetsEnabled ? item.targets : null),
    engine.currentFrame(frame), engine.stillImage(item.enabled ? item.settings : null, frame),
  ])
  extras.set('live@target', targetIcon(liveTarget.subarray(4096, 8192)))
  extras.set('result@target', targetIcon(target.subarray(4096, 8192)))
  extras.set('stock@target', targetIcon(demoTarget(null, 'target')))
  extras.set('live@cooldown', tile(liveCooldown, 32, 32))
  extras.set('result@cooldown', tile(cooldown, 32, 32))
  extras.set('stock@cooldown', tile(demoPreview(null, frame), 32, 32))
}

export function bindStage(root: HTMLElement, engine: Engine, item: Outfit, file?: ThemeFile, client?: Client) {
  const stage = $('.theme-stage', root)
  const control = <T extends HTMLElement = HTMLButtonElement>(id: string) => $<T>('[data-stage=' + id + ']', stage)
  const canvas = control<HTMLCanvasElement>('image'), ctx = canvas.getContext('2d')!
  const picture = $('.stage-picture', stage), split = $('.stage-split', stage), view = $('.stage-view', stage)
  const scale = control<HTMLSelectElement>('scale')
  const vertical = control<HTMLInputElement>('vertical'), rows = control<HTMLSelectElement>('rows')
  const before: Side = stage.querySelector('[data-side=live]') ? 'live' : 'stock'
  const extras = new Map<string, HTMLCanvasElement>()
  const textures = (side: Side, set = item) => previewTextures(engine, set, side, file, extras)
  const sources = { stock: textures('stock'), live: textures('live'), result: textures('result') }
  // Keep the original reference capture when no status or skill art changed.
  // A single UTX preview cannot include a DAT edit from another package.
  const { choices,icons,needed } = themeEffects(item)
  let stateEffects: Record<Side,HTMLCanvasElement[]> | undefined
  async function loadEffects() {
    if (file || !client || !needed) return
    const data = await loadIcons(client.needsReconnect ? undefined : client.root,client.iconRevision)
    if (disposed) return
    const art = effectSheets(data,{...item,triggers:choices})
    const focus = choices.at(-1)?.id ?? icons.find(s=>art.index.has(s.id))?.id
    const {ready,paint:model} = art.render(focus)
    if (ready) await ready
    if (disposed) return
    const result = model('result')
    if (result.rows.some(row=>row.length)) {
      stateEffects = {stock:model('stock').strips,live:model('live').strips,result:result.strips}
    }
  }
  const actions = new Map<string, number>(), offsets = new Map<string, { x: number; y: number }>()
  const hidden = new Set<string>(), scrolls = new Map<string, number>()
  const state: SceneOptions = { x: -1, y: -1, pressed: false, vertical: false, rows: 5, rotation: 0, zoom: 1,
    hidden, offsets, front: '', actions, scrolls }
  let scene: Scene = initial, side: Side | 'split' = 'result', hold = false, percent = 50
  let background: HTMLImageElement | undefined
  let loaded = false, switching = false, sceneRequest = 0
  let progress: number | undefined
  let pendingSize: ReturnType<typeof viewport> | undefined
  let hits: Hit[] = [], raf = 0, disposed = false
  let down: { hit: Hit; x: number; y: number } | undefined
  let pan: { x: number; y: number } | undefined
  const canPan = () => scale.value !== 'fit' &&
    (view.scrollWidth > view.clientWidth || view.scrollHeight > view.clientHeight)
  const events = new AbortController()
  const listen = { signal: events.signal }
  const lights = studioTracks.some(k => {
    const view = engine.highlights.get(k)
    return (item.highlightsEnabled && item.highlights[k].enabled) || (view && (!view.standard || view.current !== view.base))
  })
    ? highlightBank(engine, queue, e => notice(problem(e), true)) : undefined
  lights?.update(item, k => !file || file === trackFile(k))
  const slots = sampleStates()
  let time = 0

  // Scale the sky once per native viewport, not on every pointer event
  // or per half of a comparison. Identical pixels must underlie both sides.
  const scenery = document.createElement('canvas')
  function prepareSky() {
    const { width: W, height: H } = canvas
    scenery.width = W
    scenery.height = H
    const ctx = scenery.getContext('2d', { alpha: false })!
    ctx.fillStyle = '#77787c'
    ctx.fillRect(0, 0, W, H)
    if (background) {
      // Sky City occupies only the upper 1024 × 768 of the atlas.
      const w = background.width, h = 768
      const k = Math.max(W / w, H / h)
      ctx.drawImage(background, (w - W / k) / 2, (h - H / k) / 2, W / k, H / k, 0, 0, W, H)
    }
  }
  function draw(from: Side) {
    ctx.save()
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(scenery, 0, 0)
    if (lights && (scene === 'overview' || scene === 'shortcuts')) {
      const { count, fps } = highlightProfile.flash
      const burst = time > 0 ? Math.floor(time * fps / 1000) % (3 * count) : -1
      state.panel = panelContent(lights, from, time, slots, 5, burst < count ? burst : -1, extras.get(from + '@cooldown'))
    } else delete state.panel
    if (stateEffects && (scene==='overview' || scene==='hud')) state.effects = stateEffects[from]
    else delete state.effects
    hits = drawScene(ctx, scene, sources[from], state)
    ctx.restore()
  }
  function paint() {
    raf = 0
    if (disposed || !loaded || switching) return
    // Resizing clears the backing store. Always resize and paint together.
    if (pendingSize) {
      if (canvas.width !== pendingSize.width) canvas.width = pendingSize.width
      if (canvas.height !== pendingSize.height) canvas.height = pendingSize.height
      pendingSize = undefined
    }
    if (scenery.width !== canvas.width || scenery.height !== canvas.height) prepareSky()
    split.hidden = hold || side !== 'split'
    if (hold) draw(before)
    else if (side !== 'split') draw(side)
    else {
      draw('result')
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, Math.round(canvas.width * percent / 100), canvas.height)
      ctx.clip()
      draw(before)
      ctx.restore()
    }
    stage.dataset.ready = String(!lights || lights.ready())
  }
  function queue() {
    if (disposed || !loaded || raf) return
    stage.dataset.ready = 'false'
    raf = requestAnimationFrame(paint)
  }
  // Timed samples only affect the preview. The packages keep the client's
  // native animation frames, sequencing and playback speed. Both halves of
  // a comparison always use one clock, paused at frame zero on entry.
  const play = control('play')
  let timer: number | undefined
  function playback(on: boolean) {
    if (timer !== undefined) window.clearInterval(timer)
    timer = undefined
    const panelMotion = lights && (scene === 'shortcuts' || scene === 'overview')
    play.disabled = !panelMotion && !['overview', 'windows', 'inventory', 'hud', 'radar', 'character', 'rewards', 'exchange', 'community'].includes(scene)
    const running = on && !play.disabled
    play.title = running ? tr('Приостановить анимацию', 'Pause animations') :
      panelMotion ? tr('Воспроизвести анимацию панели', 'Play shortcut animations') :
        tr('Воспроизвести анимацию кнопок', 'Play button animations')
    play.setAttribute('aria-label', play.title)
    play.setAttribute('aria-pressed', String(running))
    play.innerHTML = icon(running ? 'pause' : 'play')
    let last = performance.now()
    if (running) timer = window.setInterval(() => {
      const now = performance.now(), elapsed = now - last
      last = now
      if (document.hidden || down || disposed) return
      if (panelMotion) {
        time += Math.min(elapsed, 150)
        state.frame = Math.floor(time / 350) % 22
      } else state.frame = ((state.frame ?? 0) + 1) % (scene === 'exchange' ? 29 : scene === 'rewards' || scene === 'overview' ? 22 : 30)
      queue()
    }, panelMotion ? 50 : scene === 'inventory' || scene === 'windows' || scene === 'character' || scene === 'rewards' || scene === 'exchange' ? 100 : 350)
  }
  play.onclick = () => playback(timer === undefined)
  playback(false)

  function select(sideName: typeof side) {
    side = sideName
    split.hidden = hold || side !== 'split'
    for (const b of stage.querySelectorAll<HTMLButtonElement>('[data-side]')) {
      b.setAttribute('aria-pressed', String(b.dataset.side === side))
    }
    queue()
  }
  function reset() {
    hidden.clear(); actions.clear(); offsets.clear(); scrolls.clear()
    if (scene === 'services' && file === 'tabs') actions.set('services:service6', 1)
    state.front = ''
    delete state.frame
    time = 0
    playback(false)
    state.rotation = 0
    state.zoom = 1
    state.x = state.y = -1
    state.pressed = false
    fit()
    down = undefined
    pan = undefined
    queue()
  }
  function moveSplit(value: number) {
    percent = Math.max(0, Math.min(100, Math.round(value)))
    split.setAttribute('aria-valuenow', String(percent))
    split.style.left = percent + '%'
    queue()
  }
  function contains(h: Hit) {
    return state.x >= h.x && state.x < h.x + h.w && state.y >= h.y && state.y < h.y + h.h
  }
  function measure(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect()
    state.x = Math.floor((e.clientX - rect.left) * canvas.width / rect.width)
    state.y = Math.floor((e.clientY - rect.top) * canvas.height / rect.height)
    return hits.findLast(h => h.kind !== 'scroll' && contains(h))
  }
  function scrollTo(hit: Hit, value: number) {
    scrolls.set(hit.id, Math.min(hit.scroll!.max, Math.max(0, Math.round(value))))
    queue()
  }
  canvas.addEventListener('wheel', e => {
    if (e.ctrlKey || !e.deltaY || down || pan) return
    const top = measure(e)
    if (!top) return
    const layer = top.id.split(':')[0] + ':'
    const area = hits.findLast(h => h.scroll && h.id.startsWith(layer) && contains(h))
    if (!area?.scroll) return
    e.preventDefault()
    const s = area.scroll
    // Trackpads deliver small pixel deltas; ordinary wheels deliver ticks.
    const ticks = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY / 100 : Math.sign(e.deltaY)
    const delta = Math.sign(ticks) * Math.max(1, Math.round(Math.abs(ticks) * s.step))
    scrollTo(area, Math.min(s.max, scrolls.get(area.id) ?? s.value) + delta)
  }, { ...listen, passive: false })
  split.onpointerdown = e => { split.setPointerCapture(e.pointerId); split.focus({ preventScroll: true }) }
  split.onpointermove = e => {
    if (!split.hasPointerCapture(e.pointerId)) return
    measure(e)
    moveSplit(state.x * 100 / canvas.width)
  }
  split.onkeydown = e => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    moveSplit(e.key === 'Home' ? 0 : e.key === 'End' ? 100 : percent + (e.key === 'ArrowRight' ? 1 : -1))
  }
  canvas.onpointerdown = e => {
    if (e.button || !e.isPrimary) return
    const hit = measure(e)
    if (!hit && canPan()) {
      canvas.setPointerCapture(e.pointerId)
      pan = { x: view.scrollLeft + e.clientX, y: view.scrollTop + e.clientY }
      canvas.style.cursor = 'grabbing'
      return
    }
    if (!hit) return
    canvas.setPointerCapture(e.pointerId)
    state.pressed = true
    state.front = hit.id.split(':')[0]!
    const off = offsets.get(hit.id)
    down = { hit, x: state.x - (off?.x ?? 0), y: state.y - (off?.y ?? 0) }
    if (hit.kind === 'scrollBar') {
      const { thumb, value, max, step } = hit.scroll!
      const y = state.y - hit.y
      const at = 15 + Math.round((hit.h - 30 - thumb!) * value / max)
      if (y < at || y >= at + thumb!) {
        const amount = y < 15 || y >= hit.h - 15 ? step : hit.h - 30
        scrollTo(hit, value + (y < at ? -amount : amount))
        down = undefined
      }
    }
    queue()
  }
  canvas.onpointermove = e => {
    if (pan) {
      view.scrollLeft = pan.x - e.clientX
      view.scrollTop = pan.y - e.clientY
      return
    }
    const hover = state.x >= 0 && hits.some(contains)
    const hit = measure(e)
    if (down?.hit.kind === 'move') {
      offsets.set(down.hit.id, { x: state.x - down.x, y: state.y - down.y })
    } else if (down?.hit.kind === 'resize') {
      offsets.set(down.hit.id, { x: 0, y: Math.min(45, Math.max(-180, state.y - down.y)) })
    } else if (down?.hit.kind === 'scrollBar') {
      const { max, thumb, value } = down.hit.scroll!
      scrollTo(down.hit, value + (state.y - down.y) * max / (down.hit.h - 30 - thumb!))
    }
    canvas.style.cursor = down?.hit.kind === 'resize' || hit?.kind === 'resize' ? 'ns-resize' :
      down?.hit.kind === 'move' ? 'grabbing' : hit?.kind === 'move' ? 'grab' :
      hit && (hit.kind !== 'action' || hit.id.includes(':')) ? 'pointer' : !hit && canPan() ? 'grab' : 'default'
    if (hit || hover || down) queue()
  }
  function release() {
    if (pan) canvas.style.cursor = 'grab'
    down = pan = undefined
    state.pressed = false
    queue()
  }
  canvas.onpointerup = e => {
    const hit = measure(e)
    if (hit && down && hit.kind === down.hit.kind && down.hit.id === hit.id) {
      switch (hit.kind) {
        case 'close': hidden.add(hit.id); break
        case 'zoomIn': state.zoom = Math.min(2.2, state.zoom + 0.3); break
        case 'zoomOut': state.zoom = Math.max(1, state.zoom - 0.3); break
        case 'rotate':
          if (hit.id === 'shortcuts') {
            state.vertical = vertical.checked = !state.vertical
            offsets.delete(hit.id)
            fit()
          } else state.rotation = (state.rotation + 45) % 360
          break
        case 'action':
          if (hit.id === 'shortcuts:min' || hit.id === 'shortcuts:max') {
            state.rows = Math.max(1, Math.min(5, state.rows + (hit.id === 'shortcuts:min' ? -1 : 1)))
            rows.value = String(state.rows)
          } else if (hit.id.includes(':')) {
            if (hit.id.startsWith('world:focus') || hit.id === 'world:zoom') {
              for (const key of offsets.keys()) if (key.startsWith('world:terrain-')) offsets.delete(key)
            }
            const count = actions.get(hit.id) ?? 0
            actions.delete(hit.id)
            actions.set(hit.id, count + 1)
          }
          break
      }
    }
    release()
  }
  canvas.onpointercancel = release
  canvas.onpointerleave = () => { state.x = state.y = -1; queue() }
  for (const button of stage.querySelectorAll<HTMLButtonElement>('[data-side]')) {
    button.onclick = () => select(button.dataset.side as typeof side)
  }
  const windowPicker = control<HTMLSelectElement>('window')
  const panel = $('.stage-panel', stage)
  const heading = $('.stage-head h2', stage)
  const title = heading.textContent
  function selectScene(chosen: Scene) {
    windowPicker.value = Object.hasOwn(additional, chosen) ? chosen : ''
    windowPicker.title = windowPicker.selectedOptions[0]!.textContent!
    windowPicker.classList.toggle('selected', !!windowPicker.value)
    for (const el of stage.querySelectorAll<HTMLElement>('[data-scene]'))
      el.setAttribute('aria-pressed', String(el.dataset.scene === chosen))
  }
  async function showScene(next: Scene) {
    // Keep the last complete frame until both the renderer and its textures
    // are available. A faster later selection always wins, even on failure.
    const request = ++sceneRequest
    selectScene(next)
    playback(false)
    switching = picture.inert = true
    view.setAttribute('aria-busy', 'true')
    stage.dataset.ready = 'false'
    window.clearTimeout(progress)
    progress = window.setTimeout(() => {
      panel.hidden = true
      heading.textContent = tr('Загрузка…', 'Loading…')
    }, 160)
    try {
      await prepareScene(next)
    } catch (error) {
      if (disposed || request !== sceneRequest) return
      selectScene(scene)
      panel.hidden = scene !== 'shortcuts'
      notice(tr('Не удалось открыть «', 'Could not open “') + sceneName(next) +
        tr('». Повторите выбор или обновите страницу. ', '”. Try again or reload the page. ') + problem(error), true)
      queue()
      return
    } finally {
      if (!disposed && request === sceneRequest) {
        switching = picture.inert = false
        view.setAttribute('aria-busy', 'false')
        window.clearTimeout(progress)
        heading.textContent = title
      }
    }
    if (disposed || request !== sceneRequest) return
    scene = next
    panel.hidden = scene !== 'shortcuts'
    reset()
  }
  for (const b of stage.querySelectorAll<HTMLButtonElement>('[data-scene]')) b.onclick = () =>
    showScene(b.dataset.scene as Scene)
  windowPicker.onchange = () => {
    if (Object.hasOwn(additional, windowPicker.value)) showScene(windowPicker.value as ExtraScene)
  }
  if (file === 'community') showScene('community')
  if (file === 'tabs') showScene('services')
  if (file === 'olympiad') showScene('olympiad')
  vertical.onchange = rows.onchange = () => {
    state.rows = Number(rows.value)
    state.vertical = vertical.checked
    reset()
  }
  control('reset').onclick = reset
  control('full').onclick = () => {
    const entering = !stage.classList.contains('large')
    stage.classList.toggle('large', entering)
    control('full').setAttribute('aria-pressed', String(entering))
    const tooltip = entering ? tr('Свернуть', 'Collapse') : tr('На весь экран', 'Full screen')
    control('full').title = tooltip
    control('full').setAttribute('aria-label', tooltip)
    fit()
  }
  function fit() {
    if (!view.clientWidth || !view.clientHeight) return
    const box = viewport(scene, state.vertical, view.clientWidth, view.clientHeight, scale.value)
    pendingSize = box
    if (canvas.width !== box.width || canvas.height !== box.height) queue()
    picture.style.width = box.cssWidth + 'px'
    picture.style.height = box.cssHeight + 'px'
    // At 1:1 the middle of the desktop is empty scenery. Start on the
    // status and effects; a background drag moves the view, not the HUD.
    view.scrollTop = scene === 'overview' ? 0 : (view.scrollHeight - view.clientHeight) / 2
    view.scrollLeft = scene === 'overview' ? 0 : (view.scrollWidth - view.clientWidth) / 2
  }
  scale.onchange = fit
  const resize = new ResizeObserver(fit)
  resize.observe(view)
  fit()
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && stage.classList.contains('large')) control('full').click()
    if (e.code !== 'Space' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]') ||
        (e.target instanceof Element && e.target.closest('input,button,a,select,summary,[contenteditable]'))) return
    e.preventDefault()
    hold = true
    queue()
  }, listen)
  const stop = () => { if (hold) { hold = false; queue() } }
  window.addEventListener('keyup', e => { if (e.code === 'Space') stop() }, listen)
  window.addEventListener('blur', stop, listen)
  void Promise.all([
    skyCity().then(image => { background = image }),
    extraTextures(engine, item, extras),
    loadEffects(),
  ].map(task => task.catch(e => { if (!disposed) notice(problem(e), true) }))).then(() => {
    loaded = true
    queue()
  })
  select('result')
  return {
    edit(theme: ThemeSettings) {
      sources.result = textures('result', { ...item, theme })
      if (side === 'split') queue()
      else select('result')
    },
    dispose() {
      disposed = true
      window.clearTimeout(progress)
      lights?.dispose()
      window.clearInterval(timer)
      resize.disconnect()
      events.abort()
      cancelAnimationFrame(raf)
    },
  }
}
