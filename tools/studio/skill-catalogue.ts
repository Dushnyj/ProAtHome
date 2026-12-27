import type { Outfit } from '../../src/sets/index.ts'
import type { Client } from './client.ts'
import { $, button, esc } from './dom.ts'
import { icon } from './art.ts'
import { tr } from './i18n.ts'
import { loadIcons } from './icon-source.ts'
import type { IconCatalogue } from './icon-catalogue.ts'

export const skillSearch = (name:string, label:string) => `<label class="si-search">${icon('search')}
  <input type="search" data-find="${name}" placeholder="${label}" aria-label="${label}" autocomplete="off"></label>`

export function bindSkillCatalogue<Settings>(host:HTMLElement,item:Outfit,client:Client,save:(next:Settings)=>Outfit,
  catalogue:(host:HTMLElement,data:IconCatalogue,item:Outfit,save:(next:Settings)=>Outfit,folder?:string) => {
    isLoading():boolean; sync(next:Outfit):void; dispose():void
  }) {
  let editor:ReturnType<typeof catalogue> | undefined
  let disposed = false
  async function open(root?:FileSystemDirectoryHandle, reload = false) {
    host.innerHTML = `<div class="pane si-empty" role="status">${tr('Загрузка иконок…','Loading icons…')}</div>`
    try {
      const data = await loadIcons(root,client.iconRevision,reload)
      if (!disposed) editor = catalogue(host,data,item,save,root?.name)
    } catch (e) {
      if (disposed) return
      host.innerHTML = `<div class="pane si-empty" role="alert">
        <h2>${root ? tr('Не удалось прочитать иконки из папки игры','Could not read the game folder icons') :
          tr('Не удалось открыть каталог','Could not open catalogue')}</h2>
        <p>${esc(e instanceof Error ? e.message : String(e))}</p>
        <div class="actions"><button class="secondary" data-retry>${tr('Повторить','Retry')}</button>
        ${root ? `<button class="secondary" data-stock>${tr('Стандартные иконки','Default icons')}</button>` : ''}
        ${button('folder',tr('Выбрать папку','Select folder'),'bare','folder')}</div></div>`
      $('[data-retry]',host).onclick = () => void open(root,true)
      if (root) $('[data-stock]',host).onclick = () => void open()
    }
  }
  void open(client.needsReconnect ? undefined : client.root)
  return {
    isLoading:() => editor?.isLoading() ?? false,
    sync(next:Outfit) { item = next; editor?.sync(next) },
    dispose() { disposed = true; editor?.dispose() },
  }
}
