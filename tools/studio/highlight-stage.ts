import type { Outfit } from '../../src/sets/index.ts'
import { demoPreview } from '../../src/cooldown/render.ts'
import { steps, totalFrames } from '../../src/cooldown/profile.ts'
import { highlightProfile } from '../../src/highlight/profile.ts'
import type { StudioTrack } from '../../src/highlight/settings.ts'
import type { Client } from './client.ts'
import type { Engine } from './engine.ts'
import { icon } from './art.ts'
import { $, notice, problem } from './dom.ts'
import { tr } from './i18n.ts'
import { autoShotLayout, shortcutLayout } from './game-geometry.ts'
import { ScenePainter, type BarContent, type SceneOptions, type SlotVisual } from './scene-draw.ts'
import { paintShortcuts, chargeCell, hasShortcut, skillCell } from './scene-game.ts'
import { tile, previewTextures, type Side } from './theme-textures.ts'
import { clipFrame, counter, firstSlot, highlightBank, panelContent, sampleStates, sampleTrack, skillNames, shotNames, trackFile } from './highlight-panel.ts'

declare const THEME_SKY: string

export function stageHtml() {
  const title = tr('Игровая панель', 'Shortcut bar')
  const vertical = tr('Вертикально', 'Vertical')
  return `<section class="pane hl-stage" aria-label="${title}">
    <div class="preview-head"><h2>${title}</h2><div class="hl-bar-options">
      <label>${tr('Рядов', 'Rows')} <select data-hl-rows>${[1,2,3,4,5].map(n =>
        `<option ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label><input type="checkbox" data-hl-vertical>${vertical}</label>
      <button class="bare" data-hl-home title="${tr('Сбросить пример', 'Reset example')}" aria-label="${tr('Сбросить пример', 'Reset example')}">${icon('reset')}</button>
    </div></div>
    <div class="hl-layout">
      <div class="hl-scene"><canvas class="hl-sky" width="1024" height="768" aria-hidden="true"></canvas><div class="hl-board">
        <canvas data-hl-panel aria-label="${title}"></canvas><div class="hl-slots"></div>
        <div class="hl-divider" role="slider" tabindex="0" aria-label="${tr('Граница сравнения','Comparison divider')}"
          aria-valuenow="50" aria-valuemin="0" aria-valuemax="100" hidden></div>
      </div></div>
      <div class="hl-below">
        <div class="hl-sides">${(['live','stock','result','split'] as const).map(side =>
          `<button class="bare" data-hl-side="${side}"></button>`).join('')}</div>
        <div class="hl-title">
          <select data-hl-example aria-label="${tr('Иконка в примере', 'Sample icon')}"></select>
          <label><input type="checkbox" data-hl-active><span data-hl-state></span></label>
          <select data-hl-zoom aria-label="${tr('Увеличение иконки', 'Icon zoom')}">
            <option value="1">1×</option><option value="2">2×</option><option value="4" selected>4×</option>
          </select>
        </div>
        <div class="hl-compare">${['before','after'].map(key =>
          `<div><canvas class="game-pixel" data-hl-detail="${key}"></canvas><span data-hl-caption="${key}"></span></div>`).join('')}</div>
        <div class="timeline">
          <button type="button" class="bare" data-hl-play></button>
          <input type="range" min="0" step="1" data-hl-time aria-label="${tr('Кадр','Frame')}">
          <output data-hl-index></output>
        </div>
        <div class="hl-play-options">
          <span data-hl-format></span>
          <button type="button" class="secondary" data-hl-load>${icon('play')}${tr('Установить заряд','Load shot')}</button>
        </div>
      </div>
    </div>
  </section>`
}

const skill = (k: StudioTrack) => k === 'silver'
const nativeTime = (k: StudioTrack, i: number) => i * 1000 / highlightProfile[k].fps
const sampleName = (n: number) => n < 4 ? skillNames[n]! : shotNames()[n-4]!

export function bindStage(root: HTMLElement, engine: Engine, initial: Outfit, client: Client,
    compatible: (track: StudioTrack) => boolean,
    focus: (track: StudioTrack, changedIcon: boolean) => void,
    onFrame: (index: number, underlay?: HTMLCanvasElement) => void) {
  const q = <T extends HTMLElement = HTMLElement>(key: string) => $<T>('[data-hl-' + key + ']', root)
  const panel = q<HTMLCanvasElement>('panel'), ctx = panel.getContext('2d')!
  const board = $('.hl-board', root), divider = $('.hl-divider', root)
  const zoom = q<HTMLSelectElement>('zoom'), rows = q<HTMLSelectElement>('rows'), example = q<HTMLSelectElement>('example')
  const vertical = q<HTMLInputElement>('vertical'), active = q<HTMLInputElement>('active')
  const slider = q<HTMLInputElement>('time'), play = q<HTMLButtonElement>('play')
  const sides = root.querySelectorAll<HTMLButtonElement>('[data-hl-side]')
  const single = client.standalone?.mod
  const settings = single && single !== 'vitality' ? { ...initial, themeEnabled: false } : initial
  const textures = (side: Side) => previewTextures(engine, settings, side, single === 'vitality' ? single : undefined, new Map())
  const sources = { stock: textures('stock'), live: textures('live'), result: textures('result') }
  let item = initial, track: StudioTrack = single === 'vitality' ? 'shot' : 'silver', chosen = firstSlot(track)
  let mode: Side | 'split' = 'result', split = 50
  let states = sampleStates(), time = nativeTime(track, 4), prev = 0, raf = 0, last = ''
  let cooldownSlot = 5, cooldownIndex = 169, cooldownStart = -1
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, disposed = false
  let shot = 5, oneShot = false
  const available = (k: StudioTrack) => engine.highlights.has(k) && !client.resource(trackFile(k)).blocked
  const original = tr('Стандартно', 'Default')
  const installed = single ? tr('В файле','In file') : tr('Сейчас в игре','In game now')
  const resultTitle = tr('Ваш вариант','Your version')
  const bank = highlightBank(engine, invalidate, e => notice(problem(e), true))
  const options: SceneOptions = { x: -1, y: -1, pressed: false, vertical: false, rows: 2, rotation: 0,
    zoom: 1, hidden: new Set(), offsets: new Map(), front: '' }
  const cached = new Map<Side, { index: number; image: HTMLCanvasElement }>()
  const cooldown = (side: Side) => {
    const k = cooldownIndex
    if (k < 0) return
    const previous = cached.get(side)
    if (previous?.index === k) return previous.image
    const bytes = side === 'stock' ? demoPreview(null, k) : engine.frame(k, side === 'live')
    const image = tile(bytes ?? demoPreview(side === 'result' && initial.enabled ? initial.settings : null, k), 32, 32)
    if (bytes) cached.set(side, { index: k, image })
    return image
  }
  engine.render(initial.enabled && (!single || single === 'cooldown') ? initial.settings : null, cooldownIndex)
  // The source is a square atlas. Its bottom 256px are padding, especially
  // noticeable when the vertical bar occupies a tall, narrow viewport.
  const sky = new Image()
  sky.src = THEME_SKY
  void sky.decode().then(() => {
    if (!disposed) $<HTMLCanvasElement>('.hl-sky', root).getContext('2d')!.drawImage(sky, 0, 0)
  }).catch(e => { if (!disposed) notice(problem(e), true) })
  const defaultZoom = { silver: '4', shot: '4', flash: '2' }
  const magnification = { ...defaultZoom }

  function invalidate() {
    if (disposed) return
    last = ''
    root.dataset.ready = 'false'
    if (!raf) raf = requestAnimationFrame(paint)
  }
  function playback(on: boolean) {
    playing = on
    prev = 0
    play.innerHTML = icon(on ? 'pause' : 'play')
    play.title = on ? tr('Пауза', 'Pause') : tr('Воспроизвести', 'Play')
    play.setAttribute('aria-label', play.title)
    play.setAttribute('aria-pressed', String(on))
    invalidate()
  }
  function frameNumber() {
    if (track !== 'flash') return clipFrame(track, time)
    // Keep the last clear frame for a short rest between preview cycles.
    const { fps, count } = highlightProfile.flash
    return Math.min(count - 1, Math.floor(time * fps / 1000 + 1e-7) % (count + 8))
  }
  function select(side: typeof mode) {
    mode = side
    for (const b of sides) b.setAttribute('aria-pressed', String(b.dataset.hlSide === side))
    divider.hidden = side !== 'split'
    invalidate()
  }
  function setSplit(pct: number) {
    split = Math.max(0, Math.min(100, Math.round(pct)))
    divider.style.left = split + '%'
    divider.setAttribute('aria-valuenow', String(split))
    invalidate()
  }
  const drag = (e: PointerEvent) => {
    const rect = panel.getBoundingClientRect()
    setSplit((e.clientX - rect.x) * 100 / rect.width)
  }
  divider.onpointerdown = e => { divider.setPointerCapture(e.pointerId); drag(e) }
  divider.onpointermove = e => { if (divider.hasPointerCapture(e.pointerId)) drag(e) }
  divider.onkeydown = e => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return
    e.preventDefault()
    setSplit(e.key === 'Home' ? 0 : e.key === 'End' ? 100 : split + (e.key === 'ArrowRight' ? 1 : -1))
  }
  for (const b of sides) {
    const key = b.dataset.hlSide as Side | 'split'
    b.textContent = { live: installed, stock: original, result: resultTitle, split: tr('Сравнить','Compare') }[key]
    b.onclick = () => select(key)
  }

  let layout = shortcutLayout(false, 2), shots = autoShotLayout(false, true, 0)
  const pad = 53
  function place() {
    options.vertical = vertical.checked
    options.rows = Number(rows.value)
    layout = shortcutLayout(options.vertical, options.rows)
    shots = autoShotLayout(options.vertical, true, 0)
    const v = options.vertical
    $('.hl-stage', root).classList.toggle('hl-vertical', v)
    panel.width = layout.width + (v ? pad + 12 : 32)
    panel.height = layout.height + (v ? 32 : pad + 12)
    board.style.width = panel.width + 'px'
    board.style.aspectRatio = panel.width + '/' + panel.height
    const slots = $('.hl-slots', root)
    slots.replaceChildren()
    const hit = (x: number, y: number, w: number, name: string, id: string, click: () => void) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.hlSlot = id
      button.title = name
      button.setAttribute('aria-label', name)
      Object.assign(button.style, { left: ((x + (v ? pad : 16)) * 100 / panel.width) + '%',
        top: ((y + (v ? 16 : pad)) * 100 / panel.height) + '%', width: w * 100 / panel.width + '%', height: w * 100 / panel.height + '%' })
      button.onclick = click
      slots.append(button)
    }
    for (let row = 0; row < layout.rows; row++) for (let i = 0; i < 12; i++) {
      if (row && !hasShortcut(row, i)) continue
      const [x,y] = layout.slot(row, i)
      const name = row ? tr('Перезарядка · ряд ', 'Cooldown · row ') + (row + 1) + ' / ' + (i + 1) : skillNames[i]!
      hit(x,y,34,name, row ? 'row' + row + '-' + i : 'f' + (i+1), () => {
        if (!row && i < 4) toggleSlot(i)
        else { cooldownSlot = row * 12 + i; cooldownStart = performance.now(); cooldownIndex = 0; invalidate() }
      })
    }
    for (const [n, group] of shots.groups.entries()) for (const [j, [x, y]] of group.slots.entries()) {
      const i = 4 + 2 * n + j
      hit(x, y, 28, sampleName(i), 'shot' + (i-4), () => toggleSlot(i))
    }
    invalidate()
  }
  function reflectSelection() {
    for (const el of root.querySelectorAll<HTMLButtonElement>('[data-hl-slot]')) {
      const id = el.dataset.hlSlot!
      if (id.startsWith('row')) continue
      const k = id.startsWith('f') ? Number(id.slice(1)) - 1 : Number(id.slice(4)) + 4
      if (id.startsWith('f') && k >= 4) continue
      el.setAttribute('aria-pressed', String(states[k]))
      el.classList.toggle('hl-current', k === chosen)
    }
    active.checked = states[chosen]!
    example.value = String(chosen)
  }
  function arrange() { place(); reflectSelection() }
  function show(k: StudioTrack, index?: number) {
    const previous = chosen
    if (index !== undefined) chosen = index
    else if (skill(k) && sampleTrack(chosen) !== k) chosen = firstSlot(k)
    else if (!skill(k)) chosen = shot
    if (!skill(k)) shot = chosen
    if (k !== track) {
      if (k === 'flash') time = nativeTime(k, 4)
      oneShot = false
    }
    track = k
    const live = available(k)
    q('side=live').hidden = !live
    if (!live && mode === 'live') select('stock')
    q('state').textContent = skill(k) ? tr('Активно', 'Active') : tr('Автозаряд', 'Auto-shot')
    zoom.value = magnification[k]
    syncDetailZoom()
    const info = highlightProfile[k]
    q('format').textContent = info.visible + ' × ' + info.visible + ' · ' + info.format + ' · ' + info.fps + ' ' + tr('кадр/с','fps')
    slider.max = String(info.count - 1)
    example.replaceChildren()
    for (const n of skill(k) ? [0,1,2,3] : [4,5,6,7]) example.add(new Option(sampleName(n), String(n)))
    reflectSelection()
    if (index !== undefined) focus(track, previous !== chosen)
    invalidate()
  }
  function toggleSlot(i: number) {
    states[i] = !states[i]
    show(sampleTrack(i), i)
  }
  example.onchange = () => {
    const i = Number(example.value)
    show(track === 'flash' ? 'flash' : sampleTrack(i), i)
  }
  active.onchange = () => { states[chosen] = active.checked; reflectSelection(); invalidate() }
  vertical.onchange = rows.onchange = arrange
  q('home').onclick = () => {
    states = sampleStates(); shot = 5; chosen = firstSlot(track)
    cooldownSlot = 5; cooldownStart = -1; cooldownIndex = 169
    rows.value = '2'; vertical.checked = false
    Object.assign(magnification, defaultZoom)
    time = nativeTime(track, 4); oneShot = false
    setSplit(50); arrange(); show(track, chosen)
  }
  q('load').onclick = () => {
    show('flash', shot)
    time = 0
    oneShot = true
    playback(true)
  }
  function syncDetailZoom() {
    $('.hl-compare',root).style.setProperty('--pixel-zoom',zoom.value)
  }
  zoom.onchange = () => { magnification[track] = zoom.value; syncDetailZoom(); invalidate() }
  slider.oninput = () => {
    oneShot = false
    time = nativeTime(track, slider.valueAsNumber)
    playback(false)
  }
  play.onclick = () => { oneShot = false; playback(!playing) }

  function charge(p: ScenePainter, sample: SlotVisual) {
    const offset = (p.ctx.canvas.width - 28) / 2
    chargeCell(p, offset, offset, sample, counter)
    if (sample.burst) p.ctx.drawImage(sample.burst,0,0)
  }
  // The actual panel texture reaches into the item (not just the outside
  // pixel). Composite the same result theme in thumbnails and in detail.
  const cells = new WeakMap<CanvasRenderingContext2D, ScenePainter>()
  function previewCharge(ctx: CanvasRenderingContext2D, sample: SlotVisual) {
    let painter = cells.get(ctx)
    if (!painter) {
      painter = new ScenePainter(ctx, sources.result, options)
      cells.set(ctx, painter)
    }
    charge(painter, sample)
  }
  function detail(target: 'before' | 'after', data: BarContent, paint: ScenePainter) {
    const c = q<HTMLCanvasElement>('detail=' + target)
    const side = track === 'flash' ? 64 : track === 'shot' ? 28 : 34
    if (c.width !== side) c.width = c.height = side
    const g = c.getContext('2d')!
    g.clearRect(0,0,side,side)
    const p = new ScenePainter(g, (file, path) => paint.get(path, file), { ...options, panel: data })
    if (chosen < 4) skillCell(p, 0, 0, data.skills[chosen]!)
    else charge(p, data.shots[chosen-4]!)
  }

  function paint(now: number) {
    raf = 0
    if (disposed || document.hidden) return
    if (playing && prev) time += Math.min(120, now - prev)
    prev = now
    if (oneShot && time >= nativeTime('flash', highlightProfile.flash.count)) {
      oneShot = false; time = nativeTime('flash', highlightProfile.flash.count - 1)
      playback(false)
    }
    if (cooldownStart >= 0) {
      const elapsed = now - cooldownStart
      cooldownIndex = elapsed < 4000 ? Math.max(0, Math.floor(elapsed * steps / 4000)) : steps + Math.floor((elapsed - 4000) / 60)
      if (cooldownIndex >= totalFrames) cooldownSlot = cooldownStart = cooldownIndex = -1
    }
    const index = frameNumber()
    const stamp = [index, clipFrame('silver', time), clipFrame('shot',time), cooldownIndex, engine.ready].join('/')
    if (stamp !== last) {
      last = stamp
      const compare: Side = mode === 'stock' || !available(track) ? 'stock' : 'live'
      q('caption=before').textContent = compare === 'live' ? installed : original
      const view = engine.highlights.get(track)
      q('caption=after').textContent = item.highlightsEnabled && item.highlights[track].enabled && compatible(track) ?
        resultTitle : view && view.current !== view.base ? tr('После отключения', 'After disabling') : tr('Без изменений', 'Unchanged')
      slider.value = String(index)
      slider.style.setProperty('--pos', 100 * index / Number(slider.max) + '%')
      q('index').textContent = (index+1) + ' / ' + (Number(slider.max)+1)
      ctx.clearRect(0,0,panel.width,panel.height)
      let underlay: HTMLCanvasElement | undefined
      const draw = (source: Side, target?: 'before' | 'after', crop?: 'left' | 'right') => {
        const data = panelContent(bank, source, time, states, track === 'flash' ? chosen : -1,
          track === 'flash' ? index : -1, cooldown(source), cooldownSlot)
        if (track === 'flash' && target === 'after') underlay = data.shots[chosen-4]!.overlay
        const p = new ScenePainter(ctx, sources[source], { ...options, panel: data })
        if (target) detail(target, data, p)
        if (!crop && mode !== source) return
        ctx.save()
        if (crop) {
          const line = Math.round(panel.width * split / 100)
          ctx.beginPath()
          ctx.rect(crop === 'left' ? 0 : line, 0, crop === 'left' ? line : panel.width - line, panel.height)
          ctx.clip()
        }
        ctx.imageSmoothingEnabled = false
        ctx.translate(options.vertical ? pad : 16, options.vertical ? 16 : pad)
        paintShortcuts(p, layout, shots)
        ctx.restore()
      }
      draw(compare, 'before', mode === 'split' ? 'left' : undefined)
      draw('result', 'after', mode === 'split' ? 'right' : undefined)
      if (mode === 'live' && compare !== 'live') draw('live')
      onFrame(index, underlay)
      root.dataset.ready = String(bank.ready() && engine.ready)
    }
    if ((playing || cooldownStart >= 0 || !engine.ready) && !raf) raf = requestAnimationFrame(paint)
  }
  function visible() { prev = 0; invalidate() }
  document.addEventListener('visibilitychange', visible)
  function change(set: Outfit, reveal = false) {
    item = set
    if (reveal) {
      if (track !== 'flash') states[chosen] = true
      reflectSelection()
      if (track === 'flash' && !playing && (frameNumber() === 0 || frameNumber() === highlightProfile.flash.count - 1)) {
        time = nativeTime(track, 4)
      }
      select('result')
    }
    bank.update(set, compatible)
    invalidate()
  }
  arrange()
  show(track)
  playback(playing)
  select('result')
  change(item)
  return {
    show: (k: StudioTrack) => show(k), chosen: () => chosen, change, previewCharge,
    dispose() {
      disposed = true
      bank.dispose()
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', visible)
    },
  }
}
