import { gameFiles } from '../../src/game-language.ts'
import type { Library } from '../../src/sets/index.ts'
import { icon } from './art.ts'
import type { Client } from './client.ts'
import { $, button, esc, notice, option } from './dom.ts'
import { gameLanguage, locale, selectLanguage, tr, type Locale } from './i18n.ts'

const github = 'https://github.com/Dushnyj/ProAtHome'
const mark = `<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
  <path d="M12 .7a11.6 11.6 0 0 0-3.66 22.61c.58.1.79-.25.79-.56v-2.16c-3.23.7-3.91-1.37-3.91-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.71.08-.71 1.17.08 1.78 1.2 1.78 1.2 1.04 1.78 2.71 1.27 3.38.97.1-.75.4-1.27.74-1.56-2.58-.3-5.29-1.29-5.29-5.74 0-1.27.46-2.31 1.2-3.12-.12-.29-.52-1.48.12-3.08 0 0 .98-.31 3.2 1.19a11.2 11.2 0 0 1 5.84 0c2.22-1.5 3.19-1.19 3.19-1.19.64 1.6.24 2.79.12 3.08.75.81 1.2 1.85 1.2 3.12 0 4.46-2.72 5.44-5.3 5.73.42.36.79 1.07.79 2.16v3.18c0 .31.21.67.8.56A11.6 11.6 0 0 0 12 .7Z"/>
</svg>`

const languages = { ru: 'Русский', en: 'English' }
function flag(lang: Locale) {
  const pattern = lang === 'ru' ?
    '<path fill="white" d="M0 0h60v40H0z"/><path fill="#174db2" d="M0 13.33h60v13.34H0z"/><path fill="#e13945" d="M0 26.67h60V40H0z"/>' :
    `<path fill="#193681" d="M0 0h60v40H0z"/>
     <path stroke="white" stroke-width="8" d="M0 0l60 40M0 40 60 0"/>
     <path stroke="#d61c39" stroke-width="3" d="M-1 1l30 20m2-2L61 39M1 41l30-20m-2-2L59-1"/>
     <path stroke="white" stroke-width="13" d="M30 0v40M0 20h60"/>
     <path stroke="#d61c39" stroke-width="8" d="M30 0v40M0 20h60"/>`
  return `<svg class="flag" aria-hidden="true" viewBox="0 0 60 40">${pattern}</svg>`
}

function choice(value: string, label: string, selected: boolean) {
  return `<button type="button" role="menuitemradio" aria-checked="${selected}" data-value="${value}" tabindex="-1">
    ${label}${selected ? icon('check') : ''}</button>`
}

function picker(id: string, label: string, current: string, content: string, items: string, note = '') {
  return `<button class="picker bare" id="${id}" type="button" aria-haspopup="menu" popovertarget="${id}-menu"
      aria-label="${label}: ${current}" title="${label}: ${current}">${content}${icon('next')}</button>
    <div popover="auto" class="picker-menu" id="${id}-menu">
      <div class="picker-heading">${label}</div>
      <div role="menu" aria-label="${label}">${items}</div>
      ${note ? `<p>${note}</p>` : ''}
    </div>`
}

function languagePicker(game: boolean) {
  const label = game ? tr('Язык игры', 'Game language') : tr('Язык сайта', 'Site language')
  const lang = game ? gameLanguage() : locale()
  const items = (['ru', 'en'] as const).map(value => choice(value,
    flag(value) + `<span lang="${value}">${languages[value]}</span>`, value === lang)).join('')
  return picker(game ? 'game-language' : 'site-language', label, languages[lang],
    (game ? `<span class="game-label">${label}</span>${icon('gamepad')}` : '') + flag(lang) + `<span class="lang-code">${lang.toUpperCase()}</span>`,
    items, game ? tr('Файл сообщений: ', 'Messages file: ') + `<code>${gameFiles[lang].systemMessages}</code>` : '')
}


export function heading(client: Client, library: Library) {
  const name = client.name
  const folder = client.needsReconnect ? tr('Подключить папку заново', 'Reconnect folder') :
    name ? tr('Сменить папку', 'Change folder') : tr('Выбрать папку игры', 'Select game folder')
  const refresh = tr('Проверить клиент', 'Check game files')
  return `<div class="client">
    ${button('folder', `<span>${esc(name || folder)}</span>`, 'secondary', 'folder', `aria-label="${folder}" title="${esc(folder)}"`)}
    ${client.root && !client.needsReconnect ? button('refresh', icon('reset'), 'bare', undefined, `aria-label="${refresh}" title="${refresh}"`) : ''}
    ${languagePicker(true)}
    </div>
    <div class="head-actions"><label for="active-set">${tr('Набор', 'Set')}</label>
      <select id="active-set" aria-label="${tr('Текущий набор', 'Active set')}">
        ${library.sets.map(s => option(s.id, s.name, s.id === library.active)).join('')}
      </select>
      <button id="apply" data-action="apply" class="primary"></button>
    </div>
    <div class="site-options">
      <a href="${github}" target="_blank" rel="noopener noreferrer" aria-label="GitHub" title="GitHub · ProAtHome">${mark}<span>GitHub</span></a>
      ${languagePicker(false)}
    </div>`
}


function position(menu: HTMLElement) {
  const { bottom, left, right } = $('#' + menu.id.replace(/-menu$/, '')).getBoundingClientRect()
  const x = menu.id === 'site-language-menu' ? right - menu.offsetWidth : left
  menu.style.top = bottom + 5 + 'px'
  menu.style.left = Math.max(6, Math.min(x, innerWidth - menu.offsetWidth - 6)) + 'px'
  menu.style.maxHeight = Math.max(0, innerHeight - bottom - 12) + 'px'
}

export function bindToolbar(render: () => void) {
  const tools = $('#tools')
  tools.addEventListener('toggle', e => {
    const menu = e.target
    if (!(menu instanceof HTMLElement) || !menu.matches('.picker-menu') || (e as ToggleEvent).newState !== 'open') return
    if (!menu.matches(':popover-open')) return
    position(menu)
    $('button[aria-checked=true]', menu).focus()
  }, true)
  window.addEventListener('resize', () => tools.querySelectorAll<HTMLElement>('.picker-menu:popover-open').forEach(position))
  tools.addEventListener('keydown', e => {
    const el = e.target
    if (!(el instanceof HTMLElement)) return
    const menu = el.closest<HTMLElement>('.picker-menu')
    if (!menu) {
      if (el.matches('.picker') && ['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); el.click() }
      return
    }
    const items = [...menu.querySelectorAll('button')]
    if (e.key === 'Tab') {
      menu.hidePopover()
      $('#' + menu.id.replace(/-menu$/, '')).focus()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    const offset = e.key === 'ArrowDown' ? 1 : -1
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 :
      (items.findIndex(b => b === el) + items.length + offset) % items.length
    items[next]!.focus()
  })
  tools.addEventListener('click', e => {
    if (!(e.target instanceof Element)) return
    const item = e.target.closest<HTMLButtonElement>('button[data-value]')
    const menu = item?.closest<HTMLElement>('.picker-menu')
    if (!item || !menu) return
    menu.hidePopover()
    const id = menu.id.replace(/-menu$/, '')
    const value = item.dataset.value
    if (value === 'ru' || value === 'en') {
      const persisted = selectLanguage(id === 'game-language' ? 'game' : 'interface', value)
      if (id === 'site-language') $('#notice').hidden = true
      render()
      if (!persisted) notice(tr('Язык изменён только в этой вкладке.', 'Language changed for this tab only.'), true)
    }
    $('#' + id).focus()
  })
}
