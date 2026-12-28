import type { Outfit } from '../sets/index.ts'
import { messagesFor } from '../sets/messages.ts'
import type { MessageEvent, Style } from '../system-messages/catalogue.ts'
import { allPresetNames, isCurrent, presetNames, shortVariant, type MessagePreset } from '../system-messages/profiles.ts'
import type { EventSettings, MessageSettings } from '../system-messages/settings.ts'
import { icon } from './art.ts'
import type { Client } from './client.ts'
import { $, dialog, esc, notice, option, problem } from './dom.ts'
import { gameLanguage, tr } from './i18n.ts'
import { categoryName, groupName, positionName, presetName } from './message-labels.ts'
import { buildPreview, defaultScreen, editEvent, editGroup, example, positions, screenAt, translated,
  type PreviewRow } from './message-preview.ts'
import { bindStage, stageHtml } from './message-stage.ts'

// Lead with an event that actually shows this profile. Once the user picks a
// row, leave it in place so they can compare profiles on that same event.
const featured:Record<MessagePreset,number> = {
  compact:95, combat:27, hunt:129,
  standard:139, classic:44, moon:24, minimal:27, pvp:27, olympiad:1492, pve:96, support:2429, quiet:48,
}
function presetDescription(preset:MessagePreset) {
  if (!isCurrent(preset)) return tr('Сохранённый пресет: ','Saved preset: ') + presetName(preset)
  return {
    standard:tr('Исходные тексты, цвета и уведомления игры.','Original game text, colors and alerts.'),
    compact:tr('Короткие строки в чате. Новых уведомлений нет.','Short chat lines. No additional alerts.'),
    combat:tr('Свой каст — в центре, цель — сверху, защита — слева.','Your cast in the center, target at the top, defense on the left.'),
    hunt:tr('Добыча и опыт — в чате. Перевес и заряды — на экране.','Loot and XP in chat. Weight and shot alerts on screen.'),
  }[preset]
}

function presetPicker() {
  return `<div class="msg-presets" role="group" aria-label="${tr('Пресет','Preset')}">
    ${presetNames.map(preset=>`<button data-msg-preset="${preset}" aria-pressed="false">
      <strong>${presetName(preset)}</strong>${icon('check')}<span></span></button>`).join('')}
  </div>
  <div class="msg-legacy" hidden></div>
  <div class="msg-summary" aria-live="polite">
    <div id="msg-about"></div><div class="msg-line"><span id="msg-stats"></span>
      <button class="bare" id="msg-custom" hidden>${tr('Мои правки','My edits')}</button>
    </div>
  </div>`
}
const filters = () => ({
  all:tr('Все','All'), available:tr('Для экрана','Screen eligible'),
  screen:tr('На экране','On screen'), changed:tr('Изменённые','Changed'), custom:tr('Мои правки','My edits'),
})
const colorTitle = () => tr('Цвет текста','Text color')
const onScreen = () => tr('На экране','On screen')
const shortTitle = () => tr('Кратко','Short')
const resetTitle = () => tr('Сбросить правки события','Reset event overrides')

export function systemMessagesHtml() {
  const search = tr('Текст или ID','Text or ID')
  return `<div class="msg-editor">
    ${stageHtml()}
    <section class="pane msg-browser">
      ${presetPicker()}
      <div class="msg-line msg-tools">
        <label>${icon('search')}<input type="search" id="msg-search" placeholder="${search}" aria-label="${search}"></label>
        <select id="msg-filter" aria-label="${tr('Показать','Show')}"></select>
      </div>
      <div class="msg-list"></div>
      <div class="msg-line msg-total"><span></span><code></code></div>
    </section>
    <section class="pane msg-settings">
      <div class="msg-line msg-target">
        <h2></h2><code></code><div class="msg-line msg-params"></div>
        <button id="msg-reset" class="bare" title="${resetTitle()}" aria-label="${resetTitle()}">${icon('reset')}</button>
      </div>
      <div class="msg-line msg-chat">
        <label for="msg-text">${tr('В чате','Chat')}</label>
        <input type="text" maxlength="512" id="msg-text" spellcheck="false">
        <label id="msg-brief"><input type="checkbox" id="msg-short">${shortTitle()}</label>
        <div class="color"><input id="msg-color" type="color" aria-label="${colorTitle()}">
          <input type="text" id="msg-hex" maxlength="7" aria-label="HEX" spellcheck="false"></div>
      </div>
      <div class="msg-line msg-hud">
        <label><input id="msg-screen" class="switch" type="checkbox">${onScreen()}</label>
        <span class="muted" id="msg-chat-only">${tr('Для этого события доступен только чат','This event supports chat only')}</span>
        <input type="text" id="msg-alert" aria-label="${tr('Текст уведомления','Alert text')}" maxlength="120" spellcheck="false">
        <select id="msg-position" aria-label="${tr('Расположение','Position')}">
          ${positions.map(n => option(String(n),positionName(n),false)).join('')}</select>
        <label class="msg-duration"><input type="number" id="msg-duration" min="1" max="60" step="1"
          aria-label="${tr('Длительность, секунд','Duration in seconds')}">${tr('с','s')}</label>
        <select id="msg-speed" aria-label="${tr('Скорость','Speed')}">
          ${option('0',tr('Обычно','Normal'),false)}${option('1',tr('Быстро','Fast'),false)}</select>
      </div>
      <p class="msg-error" role="alert" hidden></p>
    </section>
  </div>`
}

function showGroup(group:Style, settings:MessageSettings, rows:PreviewRow[]) {
  const prev = settings.groups?.find(item => item.group === group)
  const label = tr('Из пресета','From preset')
  const choice = (id:string,title:string,value?:boolean) =>
    `<label class="msg-line">${title}<select id="${id}">${option('',label,value === undefined)}
      ${option('on',tr('Вкл.','On'),value === true)}${option('off',tr('Выкл.','Off'),value === false)}
    </select></label>`
  const confirm = dialog(groupName(group) + ' · ' + rows.length,
    `<div class="msg-group">
      <label class="msg-line"><input id="msg-use-color" type="checkbox" ${prev?.color ? 'checked' : ''}>
        ${colorTitle()}<input type="color" id="msg-group-color" value="${prev?.color ?? rows[0]!.result.color}"></label>
      ${rows.some(r=>shortVariant(r.entry,settings.preset)) ? choice('msg-group-short',shortTitle(),prev?.short) : ''}
      ${rows.some(r=>r.entry.suggestion) ? choice('msg-group-screen',onScreen(),prev?.screen) : ''}
      <p>${tr('Настройки действуют на всю группу. Правки отдельных событий имеют приоритет.',
        'Applies to the whole group. Individual event edits take priority.')}</p>
    </div>`,tr('Сохранить','Save'))
  const check = $<HTMLInputElement>('#msg-use-color'), color = $<HTMLInputElement>('#msg-group-color')
  color.oninput = () => { check.checked = true }
  const short = document.querySelector<HTMLSelectElement>('#msg-group-short')
  const screen = document.querySelector<HTMLSelectElement>('#msg-group-screen')
  return confirm.then(ok => ok ? editGroup(settings,group,{
    ...(check.checked && {color:color.value.toUpperCase()}),
    ...(short?.value && {short:short.value === 'on'}),
    ...(screen?.value && {screen:screen.value === 'on'}),
  }) : undefined)
}

function searchText(e:MessageEvent) {
  return [categoryName(e), ...Object.values(e.original), e.short?.ru,e.short?.en,
    e.suggestion?.ru,e.suggestion?.en,e.native?.ru,e.native?.en].join(' ').toLowerCase()
}

// Keep the selected event when the file worker finishes or the user switches
// game language. No transient list filters or playback state go into the set.
let chosen:number | undefined
export function bindSystemMessages(item:Outfit, client:Client, save:(settings:MessageSettings)=>Outfit, status:()=>void) {
  const root = $('.msg-editor'), list = $('.msg-list',root)
  const input = (id:string) => $<HTMLInputElement>('#msg-'+id,root)
  const select = (id:string) => $<HTMLSelectElement>('#msg-'+id,root)
  const lang = gameLanguage(), files = client.messages
  const choices = presetNames.map(key=>({key,button:$<HTMLButtonElement>(`[data-msg-preset="${key}"]`,root)}))
  const customButton = $('#msg-custom',root)
  const filter = select('filter'), query = input('search')
  const chat = input('text'), short = input('short'), color = input('color'), hex = input('hex')
  const alert = input('alert'), screen = input('screen'), duration = input('duration')
  const position = select('position'), speed = select('speed')
  const error = $('.msg-error',root), reset = $<HTMLButtonElement>('#msg-reset',root)
  const params = $('.msg-params',root)
  const preview = (settings:MessageSettings) => buildPreview(lang,settings,files.rows,files.baseRows)
  let book = item.systemMessages
  let settings = messagesFor(book), rows = preview(settings)
  let selection = chosen ?? featured[settings.preset]
  const search = new Map([...rows].map(([id,row])=>[id,searchText(row.entry)]))
  const selected = () => rows.get(selection)!
  const event = () => settings.events?.find(e => e.id === selection)
  const stage = bindStage(root,item,n => changeScreen({position:n}))
  let lastField = chat
  let disposed = false

  // Cards reflect saved edits, not just the factory examples. Reuse inactive
  // samples on text input and color drags; no preview data goes into the set.
  const samples = new Map<MessagePreset,PreviewRow>()
  function renderPresets() {
    for (const {key,button} of choices) {
      const active = key === book.preset, edits = book.overrides?.[key]
      const label = edits ? presetName(key) + ' · ' + filters().custom : presetName(key)
      button.setAttribute('aria-pressed',String(active))
      button.setAttribute('aria-label',label)
      button.dataset.edited = String(!!edits)
      let sample = samples.get(key)
      if (active || !sample) {
        const values = active ? rows : preview(messagesFor(book,key))
        const custom = edits?.events?.[0]
        const group = edits?.groups?.[0]?.group
        const id = custom?.id ?? (group && [...values.values()].find(r=>r.entry.style===group)?.entry.id)
        const fallback = key === 'standard' ? 24 : key === 'hunt' ? 28 : featured[key]
        sample = values.get(id ?? fallback)!
        samples.set(key,sample)
      }
      const {entry,result} = sample
      const showChat = edits?.events?.[0]?.message?.[lang] !== undefined
      const text = example(entry,(!showChat && result.screen) ? result.screen.text : result.chat)
      const line = $('span',button)
      line.textContent = text
      line.style.setProperty('--msg-color',result.color)
      button.title = (edits ? label + ': ' + text : presetDescription(key))
    }
    const legacy = $('.msg-legacy',root)
    const saved = allPresetNames.filter(p=>!isCurrent(p) && (book.overrides?.[p] || p===book.preset))
    legacy.hidden = !saved.length
    legacy.innerHTML = saved.map(key=>`<button class="bare" data-legacy="${key}" aria-pressed="${key===book.preset}">${presetName(key)}</button>`).join('')
  }

  function revealSelection() {
    const row = list.querySelector<HTMLElement>('[aria-pressed=true]')
    if (row) list.scrollTop += row.getBoundingClientRect().top-list.getBoundingClientRect().top-list.clientHeight/3
  }
  function renderList() {
    const byGroup = new Map<string,PreviewRow[]>()
    let texts = 0, colors = 0, alerts = 0
    const counts = {all:0, available:0, screen:0, changed:0, custom:0}
    const term = query.value.trim().toLowerCase()
    const lookup = term.replace(/^#/,'')
    const custom = new Set(settings.events?.map(e=>e.id))
    const groups = new Set(settings.groups?.map(g=>g.group))
    const active = filter.value || 'all'
    for (const [id,row] of rows) {
      const {entry,result,changed} = row
      if (row.changes.chat) texts++
      if (row.changes.color) colors++
      if (row.changes.screen) alerts++
      const flags = {all:true,available:!!(entry.suggestion || entry.native),screen:!!result.screen,changed,
        custom:custom.has(id) || !!(entry.style && groups.has(entry.style))}
      for (const key of Object.keys(flags) as (keyof typeof flags)[]) if (flags[key]) counts[key]++
      if (!flags[active as keyof typeof flags]) continue
      if (term && !(/^\d+$/.test(lookup) && String(id).includes(lookup)) &&
        !search.get(id)!.includes(term) && !result.chat.toLowerCase().includes(term) &&
        !result.screen?.text.toLowerCase().includes(term)) continue
      const name = categoryName(entry)
      if (!byGroup.has(name)) byGroup.set(name,[])
      byGroup.get(name)!.push(row)
    }
    const names = filters()
    $('#msg-about',root).textContent = counts.custom
      ? [presetName(settings.preset),tr('Правки событий: ','Event edits: ')+custom.size,
        tr('Групп: ','Group edits: ')+groups.size].join(' · ')
      : presetDescription(settings.preset)
    $('#msg-stats',root).textContent = tr('Изменено: ','Changed: ') +
      [tr('текст ','text ')+texts,tr('цвет ','color ')+colors,tr('экран ','HUD ')+alerts].join(' · ')
    customButton.hidden = !counts.custom
    filter.innerHTML = (Object.keys(counts) as (keyof typeof counts)[])
      .map(k=>option(k,names[k] + ' · ' + counts[k],active === k)).join('')
    const sorted = [...byGroup].sort((a,b) => Number(!!b[1][0]!.entry.native) - Number(!!a[1][0]!.entry.native))
    list.innerHTML = sorted.map(([name,group]) => {
      const key = group[0]!.entry.style, title = tr('Настроить группу','Edit group') + ': ' + name
      return `<div class="msg-line msg-category"><strong>${name}</strong>
        ${key ? `<button class="bare" data-msg-group="${key}" title="${title}" aria-label="${title}" data-custom="${groups.has(key)}">${icon('settings')}</button>` : ''}</div>` +
        group.map(({entry,result}) => {
          const text = example(entry,result.chat), id = entry.id
          return `<button data-message="${id}" aria-pressed="${selection===id}" title="${esc(entry.original[lang])}">
            <code data-custom="${custom.has(id)}">${id}</code>
            <span style="--msg-color:${result.color}">${esc(text)}</span>
            ${result.screen ? `<i title="${onScreen()}" aria-label="${onScreen()}"></i>` : ''}
          </button>`
        }).join('')
    }).join('') || `<p>${tr('Нет подходящих событий','No matching events')}</p>`
    $('.msg-total span',root).textContent = tr('Найдено: ','Found: ') + list.querySelectorAll('[data-message]').length
    $('.msg-total code',root).textContent = files.filename
  }

  function invalid(field?:HTMLInputElement, text = '') {
    const previous = root.querySelector('[aria-invalid]')
    previous?.removeAttribute('aria-invalid')
    field?.setAttribute('aria-invalid','true')
    error.hidden = !text
    error.textContent = text
    if (!!previous !== !!field) status()
  }
  function renderFields(keep?:HTMLInputElement) {
    const {entry,result} = selected()
    const previous = event()?.screen
    const hud = result.screen ?? defaultScreen(entry,lang,settings.preset)
    const inactive = !result.screen && typeof previous === 'object' ? previous : undefined
    const update = (node:HTMLInputElement | HTMLSelectElement,value:string) => {
      if (node !== keep && node.value !== value) node.value = value
    }
    invalid()
    $('.msg-target h2',root).textContent = categoryName(entry)
    $('.msg-target code',root).textContent = '#' + selection
    reset.disabled = !event()
    update(chat,result.chat)
    update(hex,result.color)
    update(color,result.color.toLowerCase())
    const brief = shortVariant(entry,settings.preset)
    $('#msg-brief',root).hidden = !brief
    short.checked = !!brief && result.chat === brief[lang] && result.chat !== entry.original[lang]
    screen.disabled = !hud
    screen.checked = !!result.screen
    $('#msg-chat-only',root).hidden = !!hud
    for (const field of [alert,duration,position,speed]) {
      field.disabled = !result.screen
      field.hidden = !hud
    }
    $('.msg-duration',root).hidden = !hud
    if (hud) {
      update(alert,inactive?.text?.[lang] ?? hud.text)
      update(duration,String(inactive?.duration ?? hud.duration))
      update(position,String(inactive?.position ?? hud.position))
      update(speed,String(inactive?.speed ?? hud.speed))
    }
    const slots = [...new Set(entry.original[lang].match(/\$[sc]\d+/g))]
    params.hidden = !slots.length
    if (!keep) {
      lastField = chat
      params.innerHTML = slots.map(token => `<button class="bare" data-token="${token}">
        <code>${token}</code> ${esc(example(entry,token))}</button>`).join('')
    }
  }
  function refresh(edited:boolean, keep?:HTMLInputElement) {
    renderPresets()
    renderFields(keep)
    renderList()
    stage.sync(rows,selection,edited,settings.preset)
  }
  function change(next:MessageSettings, keep?:HTMLInputElement) {
    try {
      const proposed = preview(next)
      book = save(next).systemMessages
      settings = messagesFor(book)
      rows = proposed
      refresh(true,keep)
      return true
    } catch (e) {
      if (e instanceof TypeError && e.message.startsWith('Invalid system message setting:')) {
        const slots = selected().entry.original[lang].match(/\$[sc]\d+/g) ?? []
        invalid(keep, e.message.endsWith(': size') ? tr('Достигнут лимит настроек набора.','Set size limit reached.') :
          !keep?.value.trim() ? tr('Введите текст.','Enter text.') :
          (keep === chat && slots.length ? tr('Сохраните параметры: ','Keep all parameters: ') + slots.join(', ') :
            tr('Используйте только параметры исходного сообщения.','Use only parameters from the original message.')))
      } else notice(problem(e),true)
      return false
    }
  }
  function patch(data:Parameters<typeof editEvent>[2], keep?:HTMLInputElement) {
    if (change(editEvent(settings,selection,data),keep)) chosen = selection
  }
  function changeScreen(data:Extract<EventSettings['screen'],object>, keep?:HTMLInputElement) {
    const previous = event()?.screen
    patch({screen:{...(typeof previous === 'object' && previous),enabled:true,...data}},keep)
  }
  function choose(key:MessagePreset) {
    if (key === book.preset) return
    if (filter.value === 'custom' && !book.overrides?.[key]) filter.value = 'all'
    if (!chosen && !query.value && filter.value === 'all') selection = featured[key]
    change(messagesFor(book,key))
    revealSelection()
  }
  for (const {key,button} of choices) button.onclick = () => choose(key)
  $('.msg-legacy',root).onclick = e => {
    const key = e.target instanceof Element && e.target.closest('button')?.dataset.legacy
    const saved = allPresetNames.find(name=>name===key)
    if (saved) choose(saved)
  }
  customButton.onclick = () => {
    filter.value = filter.value === 'custom' ? 'all' : 'custom'
    query.value = ''
    renderList()
    list.scrollTop = 0
  }
  query.oninput = filter.onchange = () => { renderList(); list.scrollTop = 0 }
  list.onclick = e => {
    const button = e.target instanceof Element && e.target.closest('button')
    if (!button) return
    const group = button.dataset.msgGroup as Style | undefined
    if (group) {
      void showGroup(group,settings,[...rows.values()].filter(r=>r.entry.style === group))
        .then(next=>{ if (next && !disposed) change(next) })
      return
    }
    chosen = selection = Number(button.dataset.message)
    list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false')
    button.setAttribute('aria-pressed','true')
    renderFields()
    stage.sync(rows,selection,false,settings.preset)
  }
  reset.onclick = () => patch(null)
  chat.onfocus = alert.onfocus = e => { lastField = e.target as HTMLInputElement }
  params.onclick = e => {
    const token = e.target instanceof Element && e.target.closest('button')?.dataset.token
    if (!token) return
    lastField.focus()
    lastField.setRangeText(token,lastField.selectionStart!,lastField.selectionEnd!,'end')
    lastField.dispatchEvent(new Event('input',{bubbles:true}))
  }
  chat.oninput = () => {
    if (!chat.value.trim()) invalid(chat,tr('Введите текст сообщения.','Enter the message text.'))
    else patch({message:translated(event()?.message,lang,chat.value)},chat)
  }
  short.onchange = () => patch({short:short.checked,message:translated(event()?.message,lang,'')})
  color.oninput = () => patch({color:color.value.toUpperCase()},color)
  hex.oninput = () => {
    const value = hex.value.trim().replace(/^#?/,'#').toUpperCase()
    if (/^#[0-9A-F]{6}$/.test(value)) patch({color:value},hex)
    else invalid(hex,tr('Введите цвет в формате #RRGGBB.','Enter a color in #RRGGBB format.'))
  }
  screen.onchange = () => {
    if (typeof event()?.screen === 'object') changeScreen({enabled:screen.checked})
    else patch({screen:screen.checked})
  }
  alert.oninput = () => {
    const prev = event()?.screen
    const text = {...(typeof prev === 'object' && prev.text),[lang]:alert.value}
    changeScreen({text},alert)
  }
  position.onchange = () => changeScreen({position:screenAt(Number(position.value))})
  duration.oninput = () => {
    if (!duration.value || !duration.validity.valid) invalid(duration,tr('Укажите от 1 до 60 секунд.','Enter 1 to 60 seconds.'))
    else changeScreen({duration:duration.valueAsNumber},duration)
  }
  speed.onchange = () => changeScreen({speed:speed.value === '1' ? 1 : 0})
  root.addEventListener('keydown',e => {
    if (e.key === 'Escape' && e.target instanceof HTMLInputElement) renderFields()
  })
  refresh(false)
  const resize = new ResizeObserver(revealSelection)
  resize.observe(list)
  return {
    sync(next:Outfit) {
      book = next.systemMessages
      settings = messagesFor(book)
      samples.clear()
      if (filter.value === 'custom' && !book.overrides?.[book.preset]) filter.value = 'all'
      rows = preview(settings)
      refresh(true)
      revealSelection()
    },
    dispose() { disposed = true; resize.disconnect(); stage.dispose() },
  }
}
