import type { Outfit } from '../../src/sets/index.ts'
import {
  changeStyle, highlightDefaults, presetsFor, styleDefault, styleFor, studioTracks,
  type HighlightSettings, type Preset, type Style, type StudioTrack, type TrackSettings,
} from '../../src/highlight/settings.ts'
import { highlightProfile } from '../../src/highlight/profile.ts'
import { icon } from './art.ts'
import { $, button, notice, problem } from './dom.ts'
import type { Client } from './client.ts'
import type { Engine } from './engine.ts'
import { tr } from './i18n.ts'
import { bindStage, stageHtml } from './highlight-stage.ts'
import { clip, sampleIcon, singleFrame, trackFile } from './highlight-panel.ts'
import { paramName, presetName, trackName, unchanged, units, type Param } from './highlight-labels.ts'

function section(k: StudioTrack) {
  const title = trackName(k)
  const reset = tr('Сбросить раздел', 'Reset section') + ': ' + title
  return `<section class="pane hl-section" data-hl-group="${k}">
    <div class="hl-head">
      <button type="button" class="bare" data-hl-track="${k}" aria-controls="hl-settings">
        <strong>${title}</strong><span class="hl-summary"></span>
      </button>
      <button type="button" class="bare hl-reset" data-hl-reset="${k}" title="${reset}" aria-label="${reset}">${icon('reset')}</button>
      <input type="checkbox" class="switch" data-hl-enable="${k}" aria-label="${title}">
    </div></section>`
}
export function highlightsHtml() {
  return `<div id="highlights-editor" data-ready="false">
    <div class="hl-left">${stageHtml()}
      <div class="hl-foot">
        <span>${tr('Нажмите на F1–F4 или на заряд, чтобы переключить подсветку.',
          'Click F1–F4 or a shot slot to toggle its highlight.')}</span>
        ${button('file', tr('Открыть UTX','Open UTX'), 'bare','import')}
      </div>
    </div>
    <div class="hl-right"><div class="hl-tracks">${studioTracks.map(section).join('')}</div>
      <section class="pane" id="hl-settings"></section>
    </div>
  </div>`
}

function fields(track: StudioTrack, entry: TrackSettings) {
  const s = styleFor(track, entry)
  if (!s) return ''
  const flash = 'inward' in s
  const side = track === 'shot' ? 26 : 32
  function range(k: Param, value: number, min: number, max: number, step = 1) {
    return `<div class="field hl-range"><label for="hl-${k}">${paramName(k)}</label>
      <span class="range"><input id="hl-${k}" data-hl-param="${k}" type="range" min="${min}" max="${max}" step="${step}"
        value="${value}" style="--pos:${100 * (value - min) / (max - min)}%">
      <output for="hl-${k}">${value}${units(k)}</output></span></div>`
  }
  function toggle(label: string, key: string, checked: boolean) {
    return `<label class="field">${label}<input type="checkbox" class="switch" data-hl-check="${key}" ${checked ? 'checked' : ''}></label>`
  }
  function color(key: Param, hex: string) {
    const title = paramName(key)
    const hint = tr('Исходный цвет', 'Preset color') + ': ' + title
    return `<div class="field hl-color"><label for="hl-${key}">${title}</label>
      <span class="color"><input id="hl-${key}" type="color" data-hl-color="${key}" value="${hex}">
      <input data-hl-hex="${key}" type="text" spellcheck="false" maxlength="7" value="${hex}" aria-label="${title}, HEX">
      <button class="bare" type="button" data-hl-clear="${key}" title="${hint}" aria-label="${hint}">${icon('reset')}</button></span></div>`
  }
  const options = [color('color',s.color), color('accent',s.accent)]
  options.push(range('opacity',s.opacity,0,100), range('thickness',s.thickness,1,track === 'shot' ? 2 : 3,flash ? .5 : 1))
  if (flash) {
    options.push(range('size',s.size,50,120),toggle(paramName('inward'),'inward',s.inward))
  } else {
    options.push(range('inset',s.inset,0,3),range('shade',s.shade,0,80))
    if ('length' in s) options.push(range('length',s.length,3,side / 2 - 1 - s.inset))
    if ('minimum' in s) options.push(range('minimum',s.minimum,10,95))
    if ('strength' in s) options.push(range('strength',s.strength,0,100))
    if ('trail' in s) options.push(range('trail',s.trail,24,75))
    if ('width' in s) options.push(range('width',s.width,6,18))
    if ('reverse' in s) options.push(toggle(paramName('reverse'),'reverse',s.reverse))
    if (s.design !== 'comet') {
      options.push(toggle(tr('Контрастный край','Contrast edge'),'keyline',s.keyline !== null))
      if (s.keyline) options.push(color('keyline',s.keyline))
    }
  }
  return `<div class="hl-fields">${options.join('')}<button type="button" class="bare hl-defaults" data-hl-defaults>${icon('reset')}${tr('Сбросить пресет','Reset preset')}</button></div>`
}

// One worker request at a time leaves room for the main preview while the
// grid warms up. Replacing a cell cancels its pending revision by identity.
function presetGrid(engine: Engine, box: HTMLElement, previewCharge: ReturnType<typeof bindStage>['previewCharge']) {
  type Cell = {
    key: string
    entry: TrackSettings
    ctx: CanvasRenderingContext2D
    icon: HTMLCanvasElement
    frames?: ReturnType<typeof clip>
    failed?: boolean
  }
  const cells = new Map<Preset, Cell>()
  let track: StudioTrack, frame = 4, working = false
  let underlay: HTMLCanvasElement | undefined
  function draw(cell: Cell, still?: HTMLCanvasElement) {
    const { ctx, icon, frames } = cell
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    const layer = frames?.(frame) ?? still
    if (track === 'silver') {
      ctx.drawImage(icon,0,0)
      if (layer) ctx.drawImage(layer,0,0)
    } else previewCharge(ctx, track === 'shot' ? { icon, overlay: layer } : { icon, overlay: underlay, burst: layer })
  }
  async function warm() {
    if (working || document.hidden) return
    working = true
    try {
      while (cells.size && !document.hidden) {
        const cell = [...cells.values()].find(c => c.entry.preset !== 'off' && !c.frames && !c.failed)
        if (!cell) { box.setAttribute('aria-busy', 'false'); break }
        const { preset } = cell.entry
        try {
          const bytes = await engine.highlightFrames(track, cell.entry)
          if (cells.get(preset) !== cell) continue
          cell.frames = clip(track, bytes)
          if (!document.hidden) draw(cell)
        } catch (e) {
          if (cells.get(preset) !== cell) continue
          cell.failed = true
          notice(problem(e), true)
        }
      }
    } finally { working = false }
  }
  return {
    show(next: StudioTrack) {
      if (next === track) return
      cells.clear()
      track = next
      underlay = undefined
      frame = 4
    },
    update(ctx: CanvasRenderingContext2D, icon: HTMLCanvasElement, entry: TrackSettings) {
      const { preset } = entry
      const key = JSON.stringify(styleFor(track, entry))
      const old = cells.get(preset)
      if (old?.key === key && !old.failed) {
        old.icon = icon
        old.ctx = ctx
        draw(old, old.frames || preset === 'off' ? undefined : singleFrame(track, entry, frame))
        return
      }
      const cell = { key, entry, ctx, icon }
      if (old?.ctx !== ctx || old.icon !== icon) {
        // Never show a grid of identical bare icons while waiting for the
        // worker. Only paint a still when mounting or replacing the sample;
        // slider edits keep the previous clip visible until its replacement.
        draw(cell, preset === 'off' ? undefined : singleFrame(track, entry, frame))
      }
      cells.set(preset, cell)
      if (preset === 'off') return
      box.setAttribute('aria-busy', 'true')
      void warm()
    },
    sync(index: number, shot?: HTMLCanvasElement) {
      if (!cells.size || document.hidden) return
      const pending = box.getAttribute('aria-busy') === 'true'
      // The 8 fps shot can advance while the 11 fps burst is resting.
      // Even "no effect" should then show the current auto-shot below it.
      const changed = shot !== underlay
      if (index === frame && !changed && !pending) return
      underlay = shot
      frame = index
      for (const cell of cells.values()) if (cell.frames || (changed && cell.entry.preset === 'off')) draw(cell)
      // The stage invalidates on visibilitychange, even when paused.
      if (pending) void warm()
    },
    clear() {
      cells.clear()
      box.removeAttribute('aria-busy')
    },
  }
}

export function bindHighlights(engine: Engine, initial: Outfit, client: Client, change: (next: HighlightSettings) => void) {
  const root = $('#highlights-editor')
  const single = client.standalone?.mod
  const compatible = (track: StudioTrack) => {
    const file = trackFile(track)
    return (!single || file === single) && (!client.resource(file).connected || engine.highlights.has(track))
  }
  // Only the edited layer participates unconditionally in its own preview.
  // The change callback receives track settings, never this projected flag.
  let item = { ...initial, highlightsEnabled: true }
  let track: StudioTrack = single === 'vitality' ? 'shot' : 'silver'
  const group = (key: StudioTrack) => $('[data-hl-group=' + key + ']', root)
  const selected = () => item.highlights[track]
  const stage = bindStage(root, engine, item, client, compatible, (next, newIcon) => {
    if (track !== next) { track = next; expand() }
    else if (newIcon && compatible(track)) thumbnails()
  }, (index, shot) => grid.sync(index, shot))
  const grid = presetGrid(engine, $('#hl-settings', root), stage.previewCharge)

  function headers() {
    for (const k of studioTracks) {
      const row = group(k), entry = item.highlights[k]
      const open = $<HTMLButtonElement>('[data-hl-track]', row)
      open.setAttribute('aria-pressed', String(track === k))
      const toggle = $<HTMLInputElement>('[data-hl-enable]', row)
      toggle.checked = entry.enabled
      // An existing set may request a series missing in this revision of
      // the package. Let the user opt out without resetting the set.
      const wrongFile = !!single && single !== trackFile(k)
      toggle.disabled = wrongFile || (!compatible(k) && !entry.enabled)
      const title = !compatible(k) ? (single && single !== trackFile(k) ? client.resource(trackFile(k)).filename :
        tr('Недоступно','Unavailable')) : entry.enabled ? presetName(entry.preset, k) : unchanged()
      $('.hl-summary', row).textContent = title
      open.title = trackName(k) + ' · ' + title
      $<HTMLButtonElement>('[data-hl-reset]', row).disabled = wrongFile ||
        (!entry.enabled && entry.preset === 'standard' && !Object.keys(entry.styles).length)
    }
  }

  function preview(preset: Preset) {
    const c = $<HTMLCanvasElement>('[data-hl-thumb=' + preset + ']', root)
    grid.update(c.getContext('2d')!, sampleIcon(stage.chosen()), { ...selected(), preset })
  }
  function thumbnails() {
    for (const key of presetsFor(track)) preview(key)
  }

  function commit(k: StudioTrack, entry: TrackSettings, reveal: boolean) {
    const highlights = { ...item.highlights, [k]: entry }
    item = { ...item, highlights }
    change(highlights)
    headers()
    stage.change(item, reveal)
  }
  function adjust(key: Param, value: number | boolean | string | null) {
    const current = selected()
    const style = styleFor(track, current)
    if (!style) return
    const next: Style = { ...style, [key]: value }
    if (next.design === 'corners') {
      const limit = (track === 'shot' ? 13 : 16) - next.inset - 1
      next.length = Math.min(next.length,limit)
      const length = $<HTMLInputElement>('[data-hl-param=length]',root)
      length.max = String(limit)
      setRange(length, 'length', next.length)
    }
    const updated = changeStyle(track, current, next)
    commit(track, updated, true)
    preview(current.preset)
    $<HTMLButtonElement>('[data-hl-defaults]',root).disabled = !updated.styles[current.preset as Style['design']]
  }
  function setRange(input: HTMLInputElement, k: Param, value: number) {
    input.value = String(value)
    const min = Number(input.min), max = Number(input.max)
    input.style.setProperty('--pos', 100 * (value-min)/(max-min) + '%')
    $<HTMLOutputElement>('output[for=' + input.id + ']', root).value = value + units(k)
  }
  function parameters() {
    const el = $<HTMLFieldSetElement>('.hl-parameters',root)
    const entry = selected(), key = entry.preset
    el.innerHTML = fields(track, entry)
    el.disabled = !entry.enabled
    if (key === 'standard' || key === 'off') return
    const defaults = styleDefault(track, key)
    const restore = $<HTMLButtonElement>('[data-hl-defaults]',el)
    restore.disabled = !entry.styles[key]
    restore.onclick = () => {
      commit(track, changeStyle(track, selected(), defaults), true)
      parameters()
      preview(key)
    }
    for (const input of el.querySelectorAll<HTMLInputElement>('[data-hl-param]')) {
      const k = input.dataset.hlParam as Param
      input.oninput = () => { setRange(input,k,input.valueAsNumber); adjust(k,input.valueAsNumber) }
    }
    for (const input of el.querySelectorAll<HTMLInputElement>('[data-hl-check]')) {
      const k = input.dataset.hlCheck as Param
      input.onchange = () => {
        if (k === 'keyline') {
          adjust(k, input.checked ? ('keyline' in defaults && defaults.keyline || '#17130F') : null)
          parameters()
        } else adjust(k,input.checked)
      }
    }
    for (const input of el.querySelectorAll<HTMLInputElement>('[data-hl-color]')) {
      const k = input.dataset.hlColor as Param
      const hex = $<HTMLInputElement>('[data-hl-hex=' + k + ']',el)
      const clear = $<HTMLButtonElement>('[data-hl-clear=' + k + ']',el)
      const apply = (code: string) => {
        input.value = hex.value = code.toUpperCase()
        adjust(k, code.toUpperCase())
      }
      input.oninput = () => apply(input.value)
      hex.onkeydown = e => {
        if (e.key === 'Enter') { e.preventDefault(); hex.blur() }
        if (e.key === 'Escape') { hex.value = input.value.toUpperCase(); hex.blur() }
      }
      hex.onchange = () => {
        const code = hex.value.trim().replace(/^#/, '')
        if (/^[A-Fa-f0-9]{6}$/.test(code)) apply('#' + code)
        else {
          hex.value = input.value.toUpperCase()
          notice(tr('Введите цвет в формате #RRGGBB.', 'Enter a color as #RRGGBB.'), true)
        }
      }
      clear.onclick = () => apply(Reflect.get(defaults,k) ?? '#17130F')
    }
  }
  function expand() {
    headers()
    const box = $('#hl-settings',root)
    box.dataset.track = track
    box.setAttribute('aria-label', trackName(track))
    if (!compatible(track)) {
      grid.clear()
      const hint = single && single !== trackFile(track)
        ? tr('Для редактирования нужен ', 'Editing requires ') + client.resource(trackFile(track)).filename + '.'
        : tr('В файле нет совместимой серии для этой подсветки.', 'This file lacks a compatible highlight track.')
      box.innerHTML = '<div class="hl-unavailable">' + hint + '</div>'
      return
    }
    grid.show(track)
    const side = track === 'shot' ? 28 : highlightProfile[track].visible
    box.innerHTML = `<fieldset class="fields hl-options">
      <div role="radiogroup" class="hl-presets" aria-label="${trackName(track)}">
        ${presetsFor(track).map(preset => `<label class="variant hl-preset">
          <input type="radio" name="hl-preset" value="${preset}" ${selected().preset === preset && selected().enabled ? 'checked' : ''}>
          <canvas class="game-pixel" width="${side}" height="${side}" data-hl-thumb="${preset}" aria-hidden="true"></canvas>
          <span>${presetName(preset, track)}</span>${icon('check')}</label>`).join('')}
      </div><fieldset class="hl-parameters"></fieldset>
    </fieldset>`
    for (const key of presetsFor(track)) {
      const input = $<HTMLInputElement>('input[value=' + key + ']',box)
      input.onchange = () => {
        commit(track, { ...selected(), preset: key, enabled: true }, true)
        parameters()
      }
    }
    thumbnails()
    parameters()
  }
  for (const k of studioTracks) {
    const row = group(k)
    const select = () => { track = k; stage.show(k); expand() }
    $('[data-hl-track]',row).onclick = select
    const toggle = $<HTMLInputElement>('[data-hl-enable]',row)
    toggle.onchange = () => {
      commit(k, { ...item.highlights[k], enabled: toggle.checked }, false)
      select()
    }
    $('[data-hl-reset]',row).onclick = () => {
      commit(k, highlightDefaults[k], false)
      if (track === k) expand()
    }
  }
  expand()
  return {
    sync(next: Outfit) {
      item = { ...next, highlightsEnabled: true }
      stage.change(item)
      expand()
    },
    dispose() { grid.clear(); stage.dispose() },
  }
}
