import type { Outfit } from '../../src/sets/index.ts'
import {
  colorKeys, opacityKeys, themeDefaults, themeGroups, themePresets, parseTheme, scrydeGroups,
  type ThemeGroup, type ThemeSettings, type ThemeStyle, type ThemePreset,
} from '../../src/theme/settings.ts'
import { palette, type ThemeFile } from '../../src/theme/materials.ts'
import { forFile } from '../../src/theme/index.ts'
import { colorName, opacityName, groupName, presetName } from './theme-labels.ts'
import { drawMini } from './theme-scenes.ts'
import { stageHtml, bindStage } from './theme-stage.ts'
import { sampleTextures } from './theme-textures.ts'
import type { Engine } from './engine.ts'
import type { Client } from './client.ts'
import { shared } from './mods.ts'
import { icon } from './art.ts'
import { $, button, esc } from './dom.ts'
import { tr } from './i18n.ts'

const singleFile = (client: Client): ThemeFile | undefined => {
  const id = client.standalone?.mod
  return id && shared(id) ? id : undefined
}
// In standalone mode presets still belong to the whole set, but a checkbox
// for a texture in a different package must not suggest it will be exported.
function available(file?: ThemeFile) {
  const active = file ? new Set(forFile(file).map(m => m.group)) : undefined
  const groups = themeGroups.filter(g => !active || active.has(g))
  const opacity = opacityKeys.filter(key => !file || forFile(file).some(m => m.opacityKey === key))
  const colors = colorKeys.filter(key => {
    if (file === 'tabs') return key !== 'slot' && key !== 'panel'
    if (file === 'community' || file === 'olympiad') return key !== 'slot'
    return key !== 'slot' || !active || active.has('shortcuts') || active.has('inventory')
  })
  return { groups, opacity, colors }
}

function groupHint(group: ThemeGroup, file?: ThemeFile) {
  if (file === 'targets' && group === 'windows') return tr('Фон подсказок.', 'Tooltip backgrounds.')
  if (file === 'targets') return tr('Флажки в настройках, заданиях и на радаре.', 'Checkboxes in settings, quests and radar options.')
  switch (group) {
    case 'community': return tr('Рамки и кнопки доски, подсветка «Новости». Изображения глав и товаров не меняются.',
      'Board frames, buttons and News highlight. Chapter and product artwork stays unchanged.')
    case 'services': return tr('Панель сервисов и вкладки профилей A/B/C.', 'Service strip and A/B/C profile tabs.')
    case 'achievements': return tr('Кнопки, флажки и заголовки таблиц достижений.', 'Achievement buttons, checkboxes and headers.')
    case 'exchange': return tr('Поиск, покупка и регистрация товаров на бирже.', 'Marketplace listings, purchases and registration.')
    case 'olympiad': return tr('Список арен и результаты в ui.ugx.', 'Arena list and results in ui.ugx.')
    case 'special': return tr('Способности, награды на выбор, рейтинг и Семь печатей.', 'Abilities, reward choices, rankings and Seven Signs.')
    case 'shortcuts': return tr('Общий фон с компактной группой. Стрелки также используются в чате и списках.',
      'Shares a background with the compact party. The same arrows also appear in chat and lists.')
    case 'inventory': return tr('Включает шкалу веса. Рамки предметов также используются на панели умений.',
      'Includes the weight gauge. Item frames also appear on shortcut bars.')
    case 'controls': return tr('Общие кнопки, вкладки и ползунки. Кнопки разворачивания используются у цели и на панелях.',
      'Shared buttons, tabs and sliders. Expand buttons appear in both the target window and shortcut bars.')
    case 'hud': return tr('Фон компактной группы зависит от «Панелей умений».',
      'The compact party background is controlled by Shortcuts.')
    case 'radar': return tr('Флажки настроек относятся к группе «Кнопки и вкладки».',
      'Radar checkboxes belong to Controls.')
    case 'windows': return tr('Рамки и подложки окон, чата и подсказок.', 'Window frames, chat and tooltip backgrounds.')
  }
}

export function themeHtml(client: Client) {
  const file = singleFile(client)
  const fields = available(file)
  const scope = client.scope('theme')
  const connected = scope.some(r => r.connected && !r.blocked)
  const samples = scope.filter(r => !r.connected || r.blocked).map(r => r.filename)
  const reset = (label: string, key: string) => {
    const hint = tr('Сбросить', 'Reset') + ' · ' + label
    return `<button type="button" class="bare" data-theme-reset="${key}" title="${hint}" aria-label="${hint}">${icon('reset')}</button>`
  }
  const presets = themePresets.map(key => `<label class="theme-card">
    <input type="radio" name="theme" value="${key}" data-preset="${key}">
    <canvas width="176" height="44" aria-hidden="true"></canvas>
    <span>${presetName(key)}</span>${icon('check')}</label>`).join('')
  const colors = fields.colors.map(key => `<div class="theme-color">
    <label for="theme-${key}">${colorName(key)}</label>
    ${reset(colorName(key), key)}
    <div class="color"><input id="theme-${key}" type="color" data-pigment="${key}">
    <input data-pigment-hex="${key}" type="text" maxlength="7" spellcheck="false" autocomplete="off"
      aria-label="${colorName(key)} · HEX"></div></div>`).join('')
  const opacity = fields.opacity.map(key => `<div class="theme-opacity">
    <label for="alpha-${key}">${opacityName(key)}</label>
    <input id="alpha-${key}" type="range" min="0" max="100" data-alpha="${key}">
    <output for="alpha-${key}"></output>${reset(opacityName(key), 'alpha-' + key)}</div>`).join('')
  const server = new Set<ThemeGroup>(scrydeGroups)
  const groupList = (extra: boolean) => fields.groups.filter(g => server.has(g) === extra).map(g => {
    const hint = groupHint(g, file)
    return `<label title="${hint}"><input data-theme-group="${g}" aria-description="${hint}" type="checkbox">${groupName(g)}</label>`
  }).join('')
  const common = groupList(false), specific = groupList(true)
  const note = file ? tr('Копия: ', 'Copy: ') + client.resource(file).filename : client.scope('theme').map(r => r.filename).join(' · ')
  return `<div id="theme-editor">
    ${stageHtml(connected, file, samples)}
    <div class="pane theme-settings">
      <div class="theme-settings-head">
        <h2 id="theme-settings-title">${tr('Тема', 'Theme')}</h2>
        ${client.root ? '' : `<div class="reminder" title="${esc(note)}">
          ${file ? `<span>${esc(note)}</span>` : ''}
          ${button('file', file ? tr('Другой файл', 'Switch file') : tr('Открыть файл', 'Open file'), 'bare', 'import')}</div>`}
      </div>
      <fieldset class="fields" aria-labelledby="theme-settings-title">
        <div class="theme-presets">${presets}</div>
        <h2>${tr('Цвета', 'Colors')}</h2>
        <div class="theme-colors">${colors}</div>
        ${opacity ? `<h2>${tr('Непрозрачность', 'Opacity')}</h2>` : ''}
        ${opacity}
        <div class="theme-group-head"><h2>${tr('Элементы темы', 'Theme elements')}</h2>
        ${common && specific ? `<div class="group-scope">
          <button type="button" data-scope="core" aria-pressed="true">${tr('Общие', 'General')}</button>
          <button type="button" data-scope="server" aria-pressed="false">Scryde</button>
        </div>` : ''}</div>
        ${common ? `<div class="theme-groups" data-list="core">${common}</div>` : ''}
        ${specific ? `<div class="theme-groups" data-list="server" ${common ? 'hidden' : ''}>${specific}</div>` : ''}
      </fieldset>
    </div>
  </div>`
}

export function bindTheme(engine: Engine, item: Outfit, client: Client, save: (value: ThemeSettings) => void) {
  const root = $('#theme-editor')
  let theme = item.theme
  const file = singleFile(client)
  const fields = available(file)
  const stage = bindStage(root, engine, { ...item, themeEnabled: true }, file, client)
  const scopes = root.querySelectorAll<HTMLButtonElement>('[data-scope]')
  const showGroup = (server: boolean) => {
    if (!scopes.length) return
    const name = server ? 'server' : 'core'
    for (const b of scopes) b.setAttribute('aria-pressed', String(b.dataset.scope === name))
    for (const list of root.querySelectorAll<HTMLElement>('[data-list]')) list.hidden = list.dataset.list !== name
  }
  for (const b of scopes) b.onclick = () => showGroup(b.dataset.scope === 'server')
  const picker = $<HTMLSelectElement>('[data-stage=window]', root)
  picker.addEventListener('change', () => showGroup(picker.value === 'abilities' || picker.value === 'signs' || scrydeGroups.some(g => g === picker.value)))
  for (const btn of root.querySelectorAll('button[data-scene]')) btn.addEventListener('click', () => showGroup(false))
  const style = () => theme.styles[theme.preset]
  const input = (attr: string, value: string) => $<HTMLInputElement>('[data-' + attr + '=' + value + ']', root)
  const reset = (k: string) => $<HTMLButtonElement>('[data-theme-reset=' + k + ']', root)
  // A full frame needs two 32px caps and a 128px crest. Draw at native
  // resolution or larger, then scale both axes equally for narrow cards.
  const thumbnail = (preset: ThemePreset, resizeOnly = false) => {
    const radio = input('preset', preset)
    const canvas = $<HTMLCanvasElement>('canvas', radio.parentElement!)
    const card = radio.parentElement!
    if (!card.clientWidth || !card.clientHeight) return
    const width = Math.max(192, card.clientWidth)
    const height = Math.round(card.clientHeight * width / card.clientWidth)
    if (resizeOnly && canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    drawMini(ctx, sampleTextures({ ...theme, preset, groups: themeDefaults.groups }))
  }
  let pending = 0
  function sync() {
    input('preset', theme.preset).checked = true
    const colors = palette(theme)
    for (const k of fields.colors) {
      input('pigment', k).value = colors[k]
      const text = input('pigment-hex', k)
      if (text !== document.activeElement) text.value = colors[k]
      reset(k).disabled = style().colors[k] === null
    }
    for (const k of fields.opacity) {
      const field = input('alpha', k)
      const n = style().opacity[k]
      field.value = String(n)
      field.style.setProperty('--pos', n + '%')
      field.nextElementSibling!.textContent = n + '%'
      reset('alpha-' + k).disabled = n === 100
    }
    for (const g of fields.groups) input('theme-group', g).checked = theme.groups[g]
  }
  function change(next: ThemeSettings) {
    theme = parseTheme(next)
    sync()
    save(theme)
    stage.edit(theme)
    cancelAnimationFrame(pending)
    pending = requestAnimationFrame(() => thumbnail(theme.preset))
  }
  function restyle(next: ThemeStyle) {
    change({ ...theme, styles: { ...theme.styles, [theme.preset]: next } })
  }
  for (const preset of themePresets) {
    thumbnail(preset)
    input('preset', preset).onchange = () => change({ ...theme, preset })
  }
  for (const key of fields.colors) {
    const color = input('pigment', key), hex = input('pigment-hex', key)
    const set = (value: string | null) => restyle({ ...style(), colors: { ...style().colors, [key]: value } })
    color.oninput = () => set(color.value)
    reset(key).onclick = () => set(null)
    hex.oninput = () => {
      const value = hex.value.trim().replace(/^#?/, '#')
      if (/^#[0-9a-f]{6}$/i.test(value)) set(value)
    }
    hex.onblur = () => {
      if (!hex.value.trim()) set(null)
      hex.value = palette(theme)[key]
    }
    hex.onkeydown = e => { if (e.key === 'Enter') hex.blur() }
    hex.onfocus = () => hex.select()
  }
  for (const key of fields.opacity) {
    const range = input('alpha', key)
    const set = (n: number) => restyle({ ...style(), opacity: { ...style().opacity, [key]: n } })
    range.oninput = () => set(range.valueAsNumber)
    reset('alpha-' + key).onclick = () => set(100)
  }
  for (const g of fields.groups) {
    const field = input('theme-group', g)
    field.onchange = () => change({ ...theme, groups: { ...theme.groups, [g]: field.checked } })
  }
  const resize = new ResizeObserver(entries => {
    for (const { target } of entries) {
      const radio = $<HTMLInputElement>('input', target as HTMLElement)
      thumbnail(radio.value as ThemePreset, true)
    }
  })
  for (const card of root.querySelectorAll('.theme-card')) resize.observe(card)
  sync()
  return {
    sync(next: Outfit) {
      // Keep canvas, camera, selected scene and keyboard focus intact.
      theme = next.theme
      cancelAnimationFrame(pending)
      sync()
      for (const preset of themePresets) thumbnail(preset)
      stage.edit(theme)
    },
    dispose() {
      resize.disconnect()
      cancelAnimationFrame(pending)
      stage.dispose()
    },
  }
}
