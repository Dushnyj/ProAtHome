import * as sets from '../sets/index.ts'
import type { Settings } from '../cooldown/settings.ts'
import type { Client } from './client.ts'
import { editorPacks } from './editor-assets.ts'
import type { Engine } from './engine.ts'
import type { Mod } from './mods.ts'
import { $, button } from './dom.ts'
import { icon } from './art.ts'
import { tr } from './i18n.ts'
import { controls, syncControl } from './controls.ts'

export interface BoundEditor {
  sync(item: sets.Outfit): void
  dispose?(): void
  isLoading?(): boolean
  sample?(item: sets.Outfit, key: keyof Settings): void
}

interface Context {
  main: HTMLElement
  item: sets.Outfit
  source: string
  connected: boolean
  client: Client
  mount(html: string): void
  save(edit: (library: sets.Library) => sets.Library): sets.Outfit
  status(): void
}

type Editor = (context: Context) => BoundEditor

// Only resolve a factory here. The router checks that the navigation is
// still current before supplying a fresh set, file state or any DOM nodes.
export async function loadEditor(mod: Mod, engine: Engine): Promise<Editor> {
  const scope = editorPacks[mod]
  if (!scope) return factory(mod, engine)
  const [open] = await Promise.all([
    factory(mod, engine),
    import('../theme/references.ts').then(ref => ref.ensureThemePacks(scope)),
  ])
  return open
}

async function factory(mod: Mod, engine: Engine): Promise<Editor> {
  switch (mod) {
    case 'macros': {
      const { macrosHtml, bindMacros } = await import('./macros.ts')
      return ({ mount, item, connected, source, save }) => {
        mount(macrosHtml())
        return bindMacros(engine, item, connected, source, next => save(lib => sets.editMacros(lib, next)))
      }
    }
    case 'skillIcons': {
      const { skillIconsHtml, bindSkillIcons } = await import('./skill-icons.ts')
      return ({ mount, item, client, save }) => {
        mount(skillIconsHtml())
        return bindSkillIcons(item, client, next => save(lib => sets.editSkillIcons(lib, next)))
      }
    }
    case 'triggers': {
      const { triggersHtml, bindTriggers } = await import('./triggers.ts')
      return ({ mount, item, client, save }) => {
        mount(triggersHtml())
        return bindTriggers(item, client, next => save(lib => sets.editTriggers(lib, next)), engine)
      }
    }
    case 'systemMessages': {
      const { systemMessagesHtml, bindSystemMessages } = await import('./system-messages.ts')
      return ({ mount, item, client, save, status }) => {
        mount(systemMessagesHtml())
        return bindSystemMessages(item, client, next => save(lib => sets.editSystemMessages(lib, next)), status)
      }
    }
    case 'theme': {
      const { themeHtml, bindTheme } = await import('./theme.ts')
      return ({ mount, item, client, save }) => {
        mount(themeHtml(client))
        return bindTheme(engine, item, client, next => save(lib => sets.editTheme(lib, next)))
      }
    }
    case 'highlights': {
      const { highlightsHtml, bindHighlights } = await import('./highlights.ts')
      return ({ mount, item, client, save }) => {
        mount(highlightsHtml())
        return bindHighlights(engine, item, client, next => save(lib => sets.editHighlights(lib, next)))
      }
    }
    case 'marker': {
      const { markerHtml, bindMarker } = await import('./marker.ts')
      return ({ mount, main, item, connected, save }) => {
        mount(markerHtml(item, connected))
        return bindMarker(main, engine, item, next => save(lib => sets.editMarker(lib, next)))
      }
    }
    case 'bars': {
      const { barsHtml, bindBars } = await import('./bars.ts')
      return ({ mount, item, client, source, connected, save }) => {
        mount(barsHtml(source, connected, client.standalone?.mod))
        return bindBars(engine, item, client, next => save(lib => sets.editBars(lib, next)))
      }
    }
    case 'targets': {
      const { TargetEditor } = await import('./targets.ts')
      const targets = new TargetEditor(engine)
      return ({ mount, item, source, connected, save }) => {
        mount(targets.html(source, connected))
        return targets.attach(item, next => save(lib => sets.editTargets(lib, next)))
      }
    }
    case 'cooldown': {
      const { Preview } = await import('./preview.ts')
      const preview = new Preview(engine)
      const fields = (item: sets.Outfit) => {
        const root = $('#controls')
        for (const field of root.querySelectorAll('fieldset.fields')) field.remove()
        root.insertAdjacentHTML('beforeend', controls(item, preview.skill))
        syncControl(item.settings)
        return item
      }
      return ({ mount, item, source, connected }) => {
        mount(`<div class="columns" id="controls">${preview.html(!connected, source)}</div>
          ${!connected ? `<div class="reminder">${icon('info')}<span>${tr(
            'Демо. Подключите папку игры или откройте L2_SkillTime.utx для точного предпросмотра.',
            'Demo. Select your game folder or open L2_SkillTime.utx for an exact preview.')}</span>${button('file', tr('Открыть UTX отдельно', 'Open UTX file'), 'bare')}</div>` : ''}`)
        preview.attach(fields(item))
        return {
          sync: next => preview.request(fields(next)),
          sample: (next, key) => { syncControl(next.settings, key); preview.request(next, key) },
          dispose: () => preview.clear(),
        }
      }
    }
  }
}
