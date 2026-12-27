import { icon } from './art.ts'
import { errorText } from '../../src/messages.ts'
import { locale, tr } from './i18n.ts'

export const $ = <T extends HTMLElement = HTMLElement>(s: string, parent: ParentNode = document) => {
  const node = parent.querySelector<T>(s)
  if (!node) throw Error(tr('Элемент не найден: ', 'Element not found: ') + s)
  return node
}
export const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", "&#39;")
export const when = (at: number | string) => new Date(at).toLocaleString(tr('ru-RU', 'en-GB'), { dateStyle: 'short', timeStyle: 'short' })
export function button(action: string, label: string, cls = '', symbol?: Parameters<typeof icon>[0], extras = '') {
  return `<button type="button" class="${cls}" data-action="${action}" ${extras}>${symbol ? icon(symbol) : ''}${label}</button>`
}
export const option = (value: string, label: string, selected: boolean, disabled = false) =>
  `<option value="${esc(value)}"${selected ? ' selected' : ''}${disabled ? ' disabled' : ''}>${esc(label)}</option>`
export function download(name: string, data: Uint8Array | string) {
  const url = URL.createObjectURL(new Blob([typeof data === 'string' ? data : new Uint8Array(data)], {
    type: typeof data === 'string' ? 'application/json' : 'application/octet-stream',
  }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}

let timer: number | undefined
export function notice(text: string, error = false) {
  clearTimeout(timer)
  const node = $('#notice')
  node.className = error ? 'error' : ''
  node.innerHTML = `<span>${esc(text)}</span>${button('dismiss', icon('close'), 'bare', undefined, `aria-label="${tr('Закрыть сообщение', 'Dismiss notification')}"`)}`
  node.hidden = false
  if (!error) timer = window.setTimeout(() => node.hidden = true, 3500)
}

export function problem(err: unknown) {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError') return tr('Нет доступа к папке. Разрешите доступ в браузере или выберите папку заново.',
      'Folder access denied. Grant access in your browser or select the folder again.')
    if (err.name === 'NoModificationAllowedError') return tr('Файл занят. Закройте игру и лаунчер и проверьте состояние папки.',
      'File in use. Close the game and launcher, then check the folder again.')
  }
  return errorText(err, locale())
}
interface DialogOptions {
  initial?: string
  confirmFirst?: boolean
}
export function dialog(title: string, html: string, ok: string, { initial, confirmFirst = false }: DialogOptions = {}): Promise<string | undefined> {
  const d = $<HTMLDialogElement>('dialog')
  d.classList.toggle('confirm-first', confirmFirst)
  $('#modal-heading').textContent = title
  $('#modal-text').innerHTML = html + (initial === undefined ? '' : `<label class="stack">${tr('Название набора', 'Set name')}<input name="title" type="text" required maxlength="64" value="${esc(initial)}"></label>`)
  const accept = $('button[value=ok]', d)
  accept.textContent = ok || tr('Закрыть', 'Close')
  const cancel = $('button[value=cancel]', d)
  if (confirmFirst) cancel.before(accept)
  else cancel.after(accept)
  cancel.textContent = tr('Отмена', 'Cancel')
  cancel.hidden = !ok
  d.returnValue = ''
  return new Promise(resolve => {
    cancel.onclick = () => d.close('cancel')
    $('form', d).onsubmit = e => { e.preventDefault(); d.close('ok') }
    d.onclose = () => {
      const answer = d.querySelector<HTMLInputElement>('input[name=title]')?.value ?? 'ok'
      resolve(d.returnValue === 'ok' ? answer : undefined)
    }
    d.showModal()
    if (initial !== undefined) $('input', d).focus()
    else if (ok) cancel.focus()
  })
}
