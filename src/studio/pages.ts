import * as sets from '../sets/index.ts'
import { decoded, enabled, mods, modTitle, plan, type Mod, type Resource } from './mods.ts'
import type { Client } from './client.ts'
import { icon, samples } from './art.ts'
import { button, esc, option, when } from './dom.ts'
import { summary, differences } from './controls.ts'
import { tr } from './i18n.ts'

declare const COOLDOWN_ICON: string
declare const TARGETS_ICON: string
declare const BARS_ICON: string
declare const THEME_ICON: string
declare const MARKER_ICON: string
declare const HIGHLIGHTS_ICON: string
declare const SKILL_ICONS_ICON: string
declare const TRIGGERS_ICON: string
declare const MACROS_ICON: string
declare const SYSTEM_MESSAGES_ICON: string
type Category = 'combat' | 'icons' | 'interface'
const covers: Record<Mod, { group: Category; src: string }> = {
  cooldown: { group: 'combat', src: COOLDOWN_ICON },
  targets: { group: 'combat', src: TARGETS_ICON },
  highlights: { group: 'combat', src: HIGHLIGHTS_ICON },
  skillIcons: { group: 'icons', src: SKILL_ICONS_ICON },
  triggers: { group: 'icons', src: TRIGGERS_ICON },
  bars: { group: 'interface', src: BARS_ICON },
  theme: { group: 'interface', src: THEME_ICON },
  marker: { group: 'interface', src: MARKER_ICON },
  macros: { group: 'icons', src: MACROS_ICON },
  systemMessages: { group: 'interface', src: SYSTEM_MESSAGES_ICON },
}

export function home(set: sets.Outfit) {
  const active = mods.filter(mod => enabled(mod, set))
  const cards = (group: Category) => mods.filter(mod => covers[mod].group === group).map(mod => {
    const on = active.includes(mod)
    return `<a class="mod-card" data-action="configure" href="#${mod}">
      <img width="52" height="52" src="${covers[mod].src}" alt="">
      <span class="mod-text"><strong>${modTitle(mod)}</strong>
        <span class="mod-state ${on ? 'on' : ''}">${on ? tr('Включено', 'On') : tr('Выключено', 'Off')}</span>
      </span>
      <span class="configure" aria-hidden="true">${icon('next')}</span>
    </a>`
  }).join('')
  const groups: Record<Category, string> = {
    combat: tr('Бой и умения', 'Combat and skills'),
    interface: tr('Интерфейс', 'Interface'),
    icons: tr('Иконки и эффекты', 'Icons and effects'),
  }
  return `<div class="heading mod-heading"><h1>${tr('Модификации', 'Mods')}</h1>
    <span>${tr('Включено в наборе', 'Enabled in set')}: <strong>${active.length} / ${mods.length}</strong></span></div>
    ${(Object.keys(groups) as Category[]).map(group => `<section class="mod-group" aria-labelledby="group-${group}">
      <h2 id="group-${group}">${groups[group]}</h2>
      <div class="mod-grid">${cards(group)}</div>
    </section>`).join('')}`
}

export function outfits(lib: sets.Library, client: Client) {
  const resources = client.resources
  const active = sets.current(lib)
  const cards = [active, ...lib.sets.filter(s => s !== active)].map(s => {
    const { changes, blocked, applied: legacyApplied } = plan(resources, s)
    const iconJob = client.iconChange(s)
    const messageJob = client.messages.change(s)
    const applied = !iconJob && !messageJob && !blocked && !client.messages.blocked(s) && !changes.length &&
      (legacyApplied || client.iconState === 'installed' || client.messages.applied)
    const canApply = client.root && !client.needsReconnect && !blocked && client.iconState !== 'error' &&
      !client.messages.blocked(s) && iconJob !== 'recover' && (changes.length || iconJob || messageJob) && changes.every(r => r.view)
    const edited = resources.some(r => r.applied?.id === s.id)
    return `<article class="pane set-card" data-id="${s.id}">
    <div class="set-top">
      <span class="skill thumbnail" aria-hidden="true"><img class="game-pixel" src="${samples[3]!.src}" alt=""><canvas class="game-pixel" height="32" width="32" data-thumb="${s.id}"></canvas></span>
      <div><h2>${esc(s.name)}</h2><p>${summary(s)}</p></div>
      <div class="tags">${active === s ? `<span class="label">${tr('Выбран', 'Selected')}</span>` : ''}
      ${applied ? `<span class="ok">${tr('В игре', 'Applied')}</span>` : edited ? `<span class="amber">${tr('Есть правки', 'Edited')}</span>` : ''}</div>
    </div>
    <div class="set-bottom">
      <span class="muted">${when(s.updated)}</span>
      ${button('choose', tr('Открыть', 'Open'), 'secondary')}
      ${canApply ? button('apply-set', tr('Применить', 'Apply'), 'secondary', 'check') : ''}
      ${button('copy', tr('Копия', 'Duplicate'), 'bare', 'copy')}
      ${button('rename', tr('Переименовать', 'Rename'), 'bare')}
      ${button('export', tr('Экспорт', 'Export'), 'bare', 'export')}
      ${button('versions', tr('Версии · ', 'Versions · ') + s.history.length, 'bare', undefined, !s.history.length ? 'disabled' : '')}
      ${button('delete', tr('Удалить', 'Delete'), 'bare danger', undefined, lib.sets.length === 1 ? 'disabled' : '')}
    </div>
  </article>`
  }).join('')
  return `<div class="heading"><h1>${tr('Мои наборы', 'My sets')}</h1><div class="actions">
    ${button('compare', tr('Сравнить', 'Compare'), 'secondary', undefined, lib.sets.length < 2 ? 'disabled' : '')}
    ${button('import', tr('Импорт', 'Import'), 'secondary', 'import') + button('create', tr('Создать набор', 'New set'), 'primary', 'plus')}
    </div></div><div id="sets-list">${cards}</div>`
}
export function comparisons(lib: sets.Library) {
  const a = sets.current(lib)
  const b = lib.sets.find(s => s !== a)!
  const select = (name: string, item: sets.Outfit) => `<select id="${name}" aria-label="${name === 'left' ? tr('Первый набор', 'First set') : tr('Второй набор', 'Second set')}">${lib.sets.map(s => option(s.id, s.name, s === item)).join('')}</select>`
  return `<div class="pair">${select('left', a)}${select('right', b)}</div><div id="diff">${differences(a, b)}</div>`
}
// One application can involve several independent package journals. The
// library restores settings, not files: show each distinct saved version once,
// keeping its actual journal and row so a repeated name is never ambiguous.
function savedVersions(resources: readonly Resource[]) {
  const versions = new Map<string, { at: string; resource: Resource; row: number; set: sets.Snapshot }>()
  for (const resource of resources) {
    resource.view?.history.forEach((entry, row) => {
      const set = decoded(entry.snapshot)
      if (!set) return
      const key = JSON.stringify(set)
      const prev = versions.get(key)
      if (!prev || prev.at < entry.at) versions.set(key, { at: entry.at, resource, row, set })
    })
  }
  const rows = [...versions.values()].sort((a, b) => b.at.localeCompare(a.at)).map(({ at, resource, row, set }) =>
    `<div class="saved-version" data-package="${resource.mod}">
      <details><summary><strong>${esc(set.name)}</strong><time datetime="${esc(at)}">${when(at)}</time></summary>
        <p>${summary(set)}</p></details>
      ${button('recover-set', tr('В мои наборы', 'Add to my sets'), 'bare', 'plus', `data-row="${row}"`)}
    </div>`)
  if (!rows.length) return ''
  const more = rows.length > 3 ? `<details class="more-versions">
    <summary>${tr('Другие версии', 'Older versions')} · ${rows.length - 3}</summary>${rows.slice(3).join('')}</details>` : ''
  return `<section class="pane recovery-list"><h2>${tr('Наборы из истории', 'Saved set versions')}</h2>
    ${rows.slice(0, 3).join('')}${more}</section>`
}

function restoreRow(resource: Resource) {
  const d = resource.view!
  const set = resource.applied
  const subtitle = set ? esc(set.name) : tr('Набор применён', 'Set applied')
  const restore = d.baseIsOriginal ? tr('Вернуть оригинал', 'Restore original') :
    tr('Вернуть исходный файл', 'Restore base file')
  const undo = tr('Отменить последнее применение', 'Undo last application')
  return `<div class="recovery-file" data-package="${resource.mod}">
    <div class="recovery-name"><strong>${resource.filename}</strong><span>${subtitle}</span></div>
    <div class="actions">
      ${button('undo', tr('Отменить последнее', 'Undo last change'), 'bare', 'reset',
        `title="${undo}" aria-label="${undo} · ${resource.filename}" ${d.canUndo ? '' : 'disabled'}`)}
      ${button('restore', restore, 'secondary', 'restore',
        `aria-label="${restore} · ${resource.filename}" ${d.canRestore ? '' : 'disabled'}`)}
    </div>
  </div>`
}

export function restorePage(client: Client) {
  const heading = `<div class="heading"><h1>${tr('Восстановление', 'Recovery')}</h1></div>`
  // The folder banner already has the single reconnect action.
  if (client.needsReconnect) return heading
  if (!client.root) return heading + `<div class="pane connection">
    <div class="connection-row">${icon('folder')}<p>${tr('Выберите папку игры для восстановления файлов.',
      'Select your game folder to restore files.')}</p>
    ${button('folder', tr('Выбрать папку', 'Select folder'), 'primary', 'folder')}</div></div>`
  const managed = client.resources.filter(r => r.view?.canRestore || r.view?.canUndo)
  const restorable = managed.filter(r => r.view?.canRestore)
  const installed = client.iconState === 'installed', pending = client.iconState === 'pending'
  const blocked = pending || client.iconState === 'error' || client.resources.some(r => r.blocked) ||
    client.messages.unverified || client.messages.interrupted
  const icons = installed || pending ? `<div class="recovery-file">
    <div class="recovery-name"><strong>${client.skillTitle}</strong>
    <span>${pending ? tr('Запись прервана','Interrupted write') : client.iconFiles.map(file=>file.split('/').pop()).join(' · ')}</span></div>
    ${button(pending ? 'recover-icons' : 'restore-icons',pending ? tr('Завершить откат','Finish rollback') :
      tr('Вернуть исходные','Restore originals'),'secondary','restore')}</div>` : ''
  const dat = client.messages
  const messages = dat.canRestore || dat.view?.canUndo ? `<div class="recovery-file">
    <div class="recovery-name"><strong>${dat.filename}</strong><span>${modTitle('systemMessages')}</span></div>
    <div class="actions">
      ${button('undo-messages', tr('Отменить последнее','Undo last change'), 'bare', 'reset', dat.view?.canUndo ? '' : 'disabled')}
      ${button('restore-messages', tr('Вернуть исходный файл','Restore base file'), 'secondary', 'restore', dat.canRestore ? '' : 'disabled')}
    </div></div>` : ''
  const list = managed.length || icons || messages ? `<section class="pane recovery-list">
    <div class="recovery-head"><h2>${tr('Восстановление файлов', 'File recovery')}</h2>
      ${restorable.length + Number(installed) + Number(dat.canRestore) > 1 ? button('restore-all', tr('Восстановить всё', 'Restore all'), 'secondary', 'restore',
        blocked ? 'disabled' : '') : ''}</div>
    ${messages}${icons}${managed.map(restoreRow).join('')}</section>` :
    blocked || (!dat.view && !client.resources.some(r => r.view)) ? '' :
      `<p class="recovery-empty">${icon('check')}${tr('Нет изменений для отката.', 'No changes to undo.')}</p>`
  return heading + `<div id="recovery">${list}${savedVersions(client.resources)}</div>`
}

export function settingsPage(client: Client) {
  const file = client.standalone, folder = client.root
  const name = folder ? esc(folder.name) : tr('Не выбрана', 'Not selected')
  const separate = file ? file.filename :
    tr('Скачать результат без записи в папку игры.', 'Download a result without writing to the game folder.')
  return `<div class="heading"><h1>${tr('Настройки', 'Settings')}</h1></div>
    <section class="pane connection">
      <div class="connection-row">
        ${icon('folder')}
        <div><h2>${tr('Папка игры', 'Game folder')}</h2><p>${name}</p></div>
        <div class="actions">
          ${button('folder', folder ? tr('Сменить папку', 'Change folder') : tr('Выбрать папку', 'Select folder'), 'secondary')}
          ${folder ? button('forget', tr('Отключить', 'Disconnect'), 'bare') : ''}
        </div>
      </div>
      <div class="connection-row">
        ${icon('import')}
        <div><h2>${tr('Отдельный файл UTX или UGX', 'Standalone UTX or UGX')}</h2><p>${separate}</p></div>
        <div class="actions">
          ${button('file', file ? tr('Другой файл', 'Change file') : tr('Открыть файл', 'Open file'), 'secondary')}
          ${file ? button('forget', tr('Закрыть', 'Close'), 'bare') : ''}
        </div>
      </div>
    </section>`
}
