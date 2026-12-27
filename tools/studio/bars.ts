import type { Outfit } from '../../src/sets/index.ts'
import { demoBars, stockColor } from '../../src/bars/render.ts'
import { demoVitality, stockVitalityColor } from '../../src/bars/vitality-render.ts'
import type { Client } from './client.ts'
import type { PackageId } from './mods.ts'
import { previewSkin } from './bar-skin.ts'
import { forFile, previewMaterial } from '../../src/theme/index.ts'
import { layers } from '../../src/theme/plan.ts'
import {
  barDefaults, effectiveBar, groups, parseBars, standardBar, stats,
  type Bar, type BarsSettings, type Group, type Stat,
} from '../../src/bars/settings.ts'
import { icon } from './art.ts'
import { barLabel, groupName, linkLabel, statName } from './bar-labels.ts'
import { comparison, demoView, previewPainter } from './bar-preview.ts'
import { $, button, notice } from './dom.ts'
import type { Engine } from './engine.ts'
import { tr } from './i18n.ts'

type Field = Stat | 'vitality'
const fields = (group: Group): readonly Field[] => group === 'main' ? [...stats.main, 'vitality'] : stats[group]
function barRow(group: Group, stat: Field) {
  const title = groupName(group) + ' · ' + statName(stat)
  const id = 'bar-' + group + '-' + stat
  const label = (key: keyof Bar) => title + ' · ' + barLabel(key)
  const range = (key: 'brightness' | 'opacity', min: number, max: number) => `
    <label class="bar-level">
      <span>${barLabel(key)}</span>
      <span class="range">
        <input data-bar="${key}" type="range" min="${min}" max="${max}" id="${id}-${key}" aria-label="${label(key)}">
        <output for="${id}-${key}"></output>
      </span>
    </label>`
  const reset = tr('Сбросить', 'Reset') + ' · ' + title
  return `<div class="bar-row" data-stat="${stat}">
    <label for="${id}-color">${statName(stat)}</label>
    <div class="color">
      <input type="color" id="${id}-color" data-bar="color" aria-label="${label('color')}">
      <input type="text" data-bar="hex" maxlength="7" spellcheck="false" autocomplete="off" aria-label="${label('color')} · HEX"
        placeholder="${tr('Стандартно', 'Default')}" title="${tr('Введите HEX или очистите поле для исходного цвета', 'Enter HEX or clear for the original color')}">
    </div>
    ${range('brightness', 50, 150)}
    ${range('opacity', 0, 100)}
    <label class="bar-flat"><input type="checkbox" data-bar="flat" aria-label="${label('flat')}"><span>${barLabel('flat')}</span></label>
    <button type="button" class="bare" data-reset-bar aria-label="${reset}" title="${reset}">${icon('reset')}</button>
  </div>`
}

function section(group: Group, file?: PackageId) {
  const id = 'bar-' + group
  return `<fieldset data-bars-group="${group}" class="pane fields" aria-labelledby="${id}">
    <div class="bar-heading">
      <h2 id="${id}">${groupName(group)}</h2>
      ${group === 'main'
        ? `<span>${file === 'vitality' ? 'patch.utx' : tr('Персонаж, цель, питомец и саммон', 'Character, target, pet and summon')}</span>`
        : `<label><input type="checkbox" class="switch" data-link aria-label="${groupName(group)} · ${linkLabel()}">${linkLabel()}</label>`}
    </div>
    <div class="bar-body">
      <div class="bar-row bar-legend" aria-hidden="true">
        <span>${barLabel('color')}</span><span>${barLabel('brightness')}</span>
        <span>${barLabel('opacity')}</span><span>${barLabel('flat')}</span>
      </div>
      ${fields(group).filter(k => file === 'vitality' ? k === 'vitality' : file !== 'bars' || k !== 'vitality')
        .map(stat => barRow(group, stat)).join('')}
    </div>
  </fieldset>`
}

export function barsHtml(source: string, connected: boolean, file?: PackageId) {
  return `<div id="bars-editor">
    ${comparison(source, tr('Ваш вариант', 'Your version'))}
    <div class="bars-fields">
      ${groups.filter(g => file !== 'vitality' || g === 'main').map(group => section(group, file)).join('')}
      ${file === 'bars' || file === 'vitality' ? `<div class="reminder">
        <span>${file === 'bars' ? tr('Виталити', 'Vitality') : tr('Остальные полоски', 'Other bars')}</span>
        ${button('file', tr('Открыть ', 'Open ') + (file === 'bars' ? 'patch.utx' : 'L2UI_CT1.utx'), 'bare', 'import')}</div>` :
        connected ? '' : `<div class="reminder"><span>L2UI_CT1.utx · patch.utx</span>${button('file', tr('Открыть UTX отдельно', 'Open UTX file'), 'bare')}</div>`}
    </div>
  </div>`
}

export function bindBars(engine: Engine, item: Outfit, client: Client, save: (next: BarsSettings) => void) {
  const editor = $('#bars-editor')
  const file = client.standalone?.mod
  const gauges = () => layers('bars', { ...item, barsEnabled: true, bars: settings }, engine.barsStandard, engine.skins.get('bars')?.base)
  const preview = $('[data-bars-preview]')
  const current = engine.barsInstalled ?? demoView
  const base = engine.barsBase ?? demoView
  const before = previewPainter(preview, current.skin, true)
  const skin = item.themeEnabled && file !== 'vitality' ? previewSkin(base.skin, path => {
    const m = forFile('bars').find(t => t.path.toLowerCase() === path.toLowerCase())
    return m && item.theme.groups[m.group] ? previewMaterial(m, item.theme) : undefined
  }) : base.skin
  const after = previewPainter(preview, skin, false)
  const values = $<HTMLInputElement>('[data-show-values]')
  const level = $<HTMLSelectElement>('[data-vitality-level]')
  const installed = engine.vitalityInstalled ?? demoVitality(null)
  const previous = engine.vitalityBase ?? installed
  let expanded = false
  let settings = item.bars
  let pending = false
  let showSource = true
  const sides = preview.querySelectorAll<HTMLButtonElement>('button[data-side]')
  function side(name: string) {
    preview.dataset.side = name
    for (const b of sides) b.setAttribute('aria-pressed', String(b.dataset.side === name))
  }
  for (const button of sides) button.onclick = () => side(button.dataset.side!)
  function draw() {
    pending = false
    if (!editor.isConnected) return
    const options = { numbers: values.checked, level: Number(level.value), expanded }
    if (showSource) before(current.fill, installed, options)
    showSource = false
    const main = file !== 'vitality' && gauges().gauges
    const tint = file !== 'bars' && !standardBar(settings.vitality)
    after(main ? demoBars(main) : base.fill, tint ? demoVitality(settings.vitality, previous) : previous, options)
    preview.dataset.ready = 'true'
  }
  function queue() {
    preview.dataset.ready = 'false'
    if (!pending) requestAnimationFrame(draw)
    pending = true
  }
  values.onchange = level.onchange = () => { showSource = true; queue() }
  const details = preview.querySelectorAll<HTMLButtonElement>('[data-details]')
  for (const entry of details) entry.onclick = () => {
    expanded = !expanded
    for (const el of details) el.setAttribute('aria-expanded', String(expanded))
    showSource = true
    queue()
  }
  function change(next: BarsSettings) {
    settings = parseBars(next)
    side('after')
    save(settings)
    queue()
  }

  const panels: (() => void)[] = []
  for (const group of groups) {
    const panel = editor.querySelector<HTMLElement>('[data-bars-group=' + group + ']')
    if (!panel) continue
    const body = panel.querySelector<HTMLElement>('.bar-body')!
    const refresh: (() => void)[] = []
    function sync() {
      body.hidden = group !== 'main' && settings.linked[group]
      if (!body.hidden) for (const update of refresh) update()
    }
    if (group !== 'main') {
      const link = panel.querySelector<HTMLInputElement>('[data-link]')!
      panels.push(() => { link.checked = settings.linked[group] })
      link.onchange = () => {
        change({ ...settings, linked: { ...settings.linked, [group]: link.checked } })
        sync()
      }
    }
    for (const stat of fields(group)) {
      const row = body.querySelector<HTMLElement>('[data-stat=' + stat + ']')
      if (!row) continue
      const input = (key: string) => row.querySelector<HTMLInputElement>('[data-bar=' + key + ']')!
      const color = input('color'), hex = input('hex'), flat = input('flat')
      const reset = row.querySelector<HTMLButtonElement>('[data-reset-bar]')!
      const bar = () => stat === 'vitality' ? settings.vitality : effectiveBar(settings, group, stat)
      const update = () => {
        const b = bar()
        color.value = b.color ?? (stat === 'vitality' ? stockVitalityColor : stockColor(group, stat))
        hex.value = b.color ?? ''
        flat.checked = b.flat
        reset.disabled = standardBar(b)
        for (const key of ['brightness', 'opacity'] as const) {
          const field = input(key)
          field.value = String(b[key])
          field.style.setProperty('--pos', 100 * (b[key] - Number(field.min)) / (Number(field.max) - Number(field.min)) + '%')
          field.nextElementSibling!.textContent = b[key] + '%'
          field.setAttribute('aria-valuetext', b[key] + '%')
        }
      }
      refresh.push(update)
      function edit(patch: Partial<Bar>) {
        const next = { ...bar(), ...patch }
        change(stat === 'vitality' ? { ...settings, vitality: next } :
          { ...settings, [group]: { ...settings[group], [stat]: next } })
        update()
      }
      reset.onclick = () => edit(barDefaults)
      flat.onchange = () => edit({ flat: flat.checked })
      color.oninput = () => edit({ color: color.value })
      for (const key of ['brightness', 'opacity'] as const) {
        const control = input(key)
        control.oninput = () => edit({ [key]: control.valueAsNumber })
      }
      hex.onchange = () => {
        const value = hex.value.trim()
        if (!value) edit({ color: null })
        else if (/^#?[a-f\d]{6}$/i.test(value)) edit({ color: value.replace(/^#?/, '#') })
        else {
          hex.value = bar().color ?? ''
          notice(tr('Введите цвет в формате #RRGGBB.', 'Enter a color in #RRGGBB format.'), true)
        }
      }
      hex.onkeydown = e => {
        if (e.key === 'Escape') hex.value = bar().color ?? ''
        if (e.key === 'Enter' || e.key === 'Escape') hex.blur()
      }
    }
    panels.push(sync)
  }
  for (const sync of panels) sync()
  draw()
  return {
    sync(next: Outfit) {
      settings = next.bars
      for (const sync of panels) sync()
      side('after')
      queue()
    },
  }
}
