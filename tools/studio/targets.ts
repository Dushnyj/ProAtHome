import type { Outfit } from '../../src/sets/index.ts'
import { frameBytes } from '../../src/targets/profile.ts'
import { parseTargets, states, targetDefaults, untouchedIndicator, untouchedTargets, type Indicator, type State, type TargetSettings } from '../../src/targets/settings.ts'
import { icon } from './art.ts'
import { $, button, esc, notice, problem } from './dom.ts'
import type { Engine } from './engine.ts'
import { tr } from './i18n.ts'
import { defaultInk } from '../../src/targets/symbols.ts'
import { bindChoices, iconChoices } from './target-choices.ts'
import { targetLabel, targetName } from './target-labels.ts'

const seeds: Record<State, string> = { normal: '#B5AFA5', target: '#528AC6', attack: '#DE5931' }
const unit = (key: string) => key === 'opacity' ? '%' : ' px'
const stock = () => tr('Стандартно', 'Default')
const reset = () => tr('Сбросить индикатор', 'Reset indicator')

function panel(state: State, source: string, result: string) {
  const title = targetName(state)
  const id = (key: string) => 'indicator-' + state + '-' + key
  const slider = (key: 'size' | 'opacity' | 'stroke', min: number, max: number) =>
    `<div class="field"><label for="${id(key)}">${targetLabel(key)}</label>
      <span class="range"><input id="${id(key)}" data-param="${key}" type="range" min="${min}" max="${max}">
      <output for="${id(key)}"></output></span></div>`
  const color = (key: 'color' | 'strokeColor') => {
    const original = tr('Вернуть исходный цвет', 'Restore original color')
    return `<div class="field" data-row="${key}"><label for="${id(key)}">${targetLabel(key)}</label>
      <span class="color"><input id="${id(key)}" type="color" data-param="${key}">
        <input type="text" data-target-hex="${key}" aria-label="${targetLabel(key)}, HEX" maxlength="7" spellcheck="false" placeholder="${stock()}">
        ${key === 'color' ? `<button type="button" class="bare" data-original-color title="${original}" aria-label="${original}">${icon('reset')}</button>` : ''}
      </span></div>`
  }
  const sample = (kind: 'source' | 'custom', label: string) =>
    `<div class="name-row"><span class="name-caption">${label}</span>
      <div class="nameplate">
        <canvas class="game-pixel" aria-hidden="true" data-sample-kind="${kind}" width="16" height="16"></canvas>
        <b dir="auto" data-name></b>
        <canvas class="game-pixel" aria-hidden="true" data-mirror="${kind}" width="16" height="16"></canvas>
      </div>
    </div>`
  return `<section class="pane target-panel" data-state="${state}" aria-labelledby="${id('label')}">
    <div class="preview-head">
      <h2 id="${id('label')}">${title}</h2>
      <button type="button" class="bare" data-reset-indicator aria-label="${reset()}: ${title}" title="${reset()}">${icon('reset')}</button>
      <input type="checkbox" class="switch" aria-label="${targetLabel('visible')}: ${title}" title="${targetLabel('visible')}" data-param="visible">
    </div>
    <div class="picture target-picture">
      ${sample('source', source)}
      ${sample('custom', result)}
    </div>
    <fieldset class="fields">
      ${iconChoices(state)}
      ${color('color') + slider('opacity', 0, 100) + slider('size', 6, 16)}
      <hr>
      ${slider('stroke', 0, 2) + color('strokeColor')}
    </fieldset>
  </section>`
}

function draw(root: HTMLElement, bytes: Uint8Array, kind: 'source' | 'custom') {
  for (const [i, state] of states.entries()) {
    const selector = `section[data-state="${state}"] :is(canvas[data-sample-kind="${kind}"],canvas[data-mirror="${kind}"])`
    const raw = new Uint8ClampedArray(bytes.subarray(i * frameBytes, (i + 1) * frameBytes))
    const image = new ImageData(raw, 32, 32)
    for (const canvas of root.querySelectorAll<HTMLCanvasElement>(selector)) {
      // The client uses x,y = 1..16 of each DXT5 image. Mirror the second
      // occurrence in CSS, not in the file shared by both sides of the name.
      canvas.getContext('2d')!.putImageData(image, -1, -1)
    }
  }
}

export class TargetEditor {
  private name = 'MoonCat'
  private zoom = 1
  private engine: Engine
  private pending: { root: HTMLElement; settings: TargetSettings } | undefined
  private busy = false
  constructor(engine: Engine) { this.engine = engine }

  html(source: string, connected: boolean) {
    const result = tr('Ваш вариант', 'Your version')
    return `<div id="targets-editor" data-zoom="${this.zoom}">
      <div class="target-tools">
        <label for="target-name">${tr('Имя в примере', 'Preview name')}</label>
        <input type="text" maxlength="20" id="target-name" spellcheck="false" value="${esc(this.name)}" placeholder="MoonCat">
        <div class="target-zoom" role="group" aria-label="${tr('Масштаб предпросмотра', 'Preview scale')}">
          ${[1, 2].map(n => `<button type="button" data-scale="${n}" aria-pressed="${this.zoom === n}">${n}×</button>`).join('')}
        </div>
        <span class="label">${connected ? '16 × 16 · DXT5' : tr('Демо', 'Demo')}</span>
      </div>
      <div class="target-panels">${states.map(state => panel(state, source, result)).join('')}</div>
      ${!connected ? `<div class="reminder">${icon('info')}<span>${tr(
        'Для точного предпросмотра подключите папку игры или откройте L2UI.utx.',
        'Select your game folder or open L2UI.utx for an exact preview.')}</span>
        ${button('file', tr('Открыть UTX отдельно', 'Open UTX file'), 'bare')}</div>` : ''}
    </div>`
  }

  attach(item: Outfit, edit: (next: TargetSettings) => void) {
    const root = $('#targets-editor')
    let settings = item.targets
    const panels: (() => void)[] = []
    const name = $<HTMLInputElement>('#target-name', root)
    const rename = () => {
      this.name = name.value
      for (const text of root.querySelectorAll('[data-name]')) text.textContent = this.name.trim() || 'MoonCat'
    }
    name.oninput = rename
    rename()
    for (const scale of root.querySelectorAll<HTMLButtonElement>('[data-scale]')) scale.onclick = () => {
      this.zoom = Number(scale.dataset.scale)
      root.dataset.zoom = String(this.zoom)
      for (const other of root.querySelectorAll('[data-scale]')) other.setAttribute('aria-pressed', String(other === scale))
    }

    for (const state of states) {
      const node = $('[data-state=' + state + ']', root)
      const field = $<HTMLFieldSetElement>('fieldset', node)
      const visible = $<HTMLInputElement>('[data-param=visible]', node)
      const reset = $<HTMLButtonElement>('[data-reset-indicator]', node)
      const original = $<HTMLButtonElement>('[data-original-color]', node)
      const sync = () => {
        const s = settings[state]
        syncChoices(s)
        $('.name-row:last-child .name-caption', node).textContent =
          untouchedIndicator(s) ? tr('Без изменений', 'Unchanged') : tr('Ваш вариант', 'Your version')
        visible.checked = s.visible
        field.disabled = !s.visible
        reset.disabled = JSON.stringify(s) === JSON.stringify(untouchedTargets[state])
        original.disabled = s.color === null
        $('[data-row=strokeColor]', node).hidden = !s.stroke
        for (const input of field.querySelectorAll<HTMLInputElement>('[data-param]')) {
          const key = input.dataset.param as keyof Indicator
          const v = s[key]
          if (typeof v === 'number') {
            input.value = String(v)
            input.style.setProperty('--pos', 100 * (v - Number(input.min)) / (Number(input.max) - Number(input.min)) + '%')
            $('output', input.parentElement!).textContent = v + unit(key)
          } else if (typeof v !== 'boolean') {
            const fallback = s.symbol === 'standard' || s.symbol === 'unchanged' ? seeds[state] :
              s.symbol === 'custom' ? '#FFFFFF' : defaultInk[state]
            input.value = v ?? fallback
            $<HTMLInputElement>('[data-target-hex=' + key + ']', field).value = v ?? ''
          }
        }
      }
      const update = (patch: Partial<Indicator>) => {
        try {
          const changed = { ...settings[state], ...patch }
          // Hiding and showing an untouched third-party icon must not replace it.
          if (changed.symbol === 'unchanged' && !untouchedIndicator({ ...changed, visible: true })) changed.symbol = 'standard'
          const next = parseTargets({ ...settings, [state]: changed })
          edit(next)
          settings = next
          this.request(root, settings)
        } catch (e) { notice(problem(e), true) }
        sync()
      }
      const syncChoices = bindChoices(node, state, this.engine, update)
      reset.onclick = () => update(untouchedTargets[state])
      original.onclick = () => update({ color: null })
      visible.onchange = () => update({ visible: visible.checked })
      for (const el of field.querySelectorAll<HTMLInputElement>('input[data-param]')) {
        el.oninput = () => update({ [el.dataset.param!]: el.type === 'color' ? el.value : el.valueAsNumber })
      }
      for (const el of field.querySelectorAll<HTMLInputElement>('input[data-target-hex]')) {
        el.onchange = () => {
          const value = el.value.trim()
          const key = el.dataset.targetHex!
          if (value && !/^#?[0-9a-f]{6}$/i.test(value)) {
            notice(tr('Введите цвет в формате #RRGGBB.', 'Enter a color in #RRGGBB format.'), true)
            sync()
          } else update({ [key]: value ? value.replace(/^#?/, '#') : targetDefaults[state][key as 'color' | 'strokeColor'] })
        }
        el.onkeydown = e => {
          if (e.key === 'Enter') el.blur()
          else if (e.key === 'Escape') { sync(); el.blur() }
        }
      }
      panels.push(sync)
      sync()
    }

    void this.engine.currentIndicators().then(current => {
      if (root.isConnected) draw(root, current, 'source')
    }).catch(e => { if (root.isConnected) notice(problem(e), true) })
    this.request(root, settings)
    return {
      sync: (next: Outfit) => {
        settings = next.targets
        for (const sync of panels) sync()
        this.request(root, settings)
      },
    }
  }

  private request(root: HTMLElement, settings: TargetSettings) {
    root.dataset.rendered = 'false'
    this.pending = { root, settings }
    if (!this.busy) void this.flush()
  }
  private async flush() {
    this.busy = true
    try {
      while (this.pending) {
        const { root, settings } = this.pending
        this.pending = undefined
        try {
          const frame = await this.engine.targetImages(settings)
          if (root.isConnected && !this.pending) {
            draw(root, frame, 'custom')
            root.dataset.rendered = 'true'
          }
        } catch (e) { if (root.isConnected && !this.pending) notice(problem(e), true) }
      }
    } finally { this.busy = false }
  }
}
