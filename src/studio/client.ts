import type * as deploy from '../deploy/index.ts'
import { gameLimit } from '../deploy/storage.ts'
import type { Snapshot, Store } from '../sets/index.ts'
import { snapshot } from '../sets/index.ts'
import type { Engine } from './engine.ts'
import { $, button, dialog, download, esc, notice, problem } from './dom.ts'
import { decoded, editorFor, modTitle, owns, packages, plan, Resource, type Mod, type PackageId } from './mods.ts'
import { trackName } from './highlight-labels.ts'
import { failure } from '../messages.ts'
import { tr } from './i18n.ts'
import { deployIcons, iconPaths, inspectIcons, nextIconAction, noIcons, skillEdits, staleIconLog,
  type IconAction, type IconStatus, type SkillEdits } from './icon-deploy.ts'
import { paths } from '../skill-icons/transaction.ts'
import { MessageClient } from './message-client.ts'

type Directory = FileSystemDirectoryHandle & {
  queryPermission(options: { mode: 'read' | 'readwrite' }): Promise<PermissionState>
  requestPermission(options: { mode: 'read' | 'readwrite' }): Promise<PermissionState>
}
const pick = (window as Window & { showDirectoryPicker?: (options: { mode: 'read' }) => Promise<Directory> }).showDirectoryPicker
type Action = 'recover' | 'archive' | 'apply' | 'undo' | 'restore'
const messageActions = {
  'restore-messages':'restore', 'undo-messages':'undo', 'recover-messages':'recover', 'archive-messages':'archive',
} as const
type MessageAction = keyof typeof messageActions
const isMessageAction = (key:string):key is MessageAction => Object.hasOwn(messageActions,key)

async function allow(root: Directory, mode: 'read' | 'readwrite', ask: boolean) {
  if (await root.queryPermission({ mode }) === 'granted') return true
  return ask && await root.requestPermission({ mode }) === 'granted'
}
export class Client {
  root: Directory | undefined
  private iconLog: IconStatus = noIcons
  private appliedIcons: SkillEdits | undefined
  iconRevision = 0
  get iconState() { return this.iconLog.state }
  get iconFiles() { return iconPaths(this.iconLog) }
  get skillTitle() {
    const {triggers,pack,talents} = this.iconLog
    return [triggers && modTitle('triggers'),(pack || talents) && modTitle('skillIcons')].filter(Boolean).join(' · ')
  }
  skillFiles(set:Snapshot) { return iconPaths(this.iconLog,skillEdits(set)) }
  iconChange(set: Snapshot) { return nextIconAction(this.iconLog, set, this.appliedIcons) }
  readonly resources: Resource[]
  readonly messages = new MessageClient()
  private storage: Store | undefined
  private active = false
  private datOnly = false
  private readonly deferred = new Set<Resource>()
  needsPackage: (r: Resource) => boolean = r => r.mod !== 'marker'
  needsMessages = () => false
  private folderIssue: 'permission' | 'missing' | undefined
  changed = () => { }
  get working() { return this.active }
  get needsReconnect() { return this.folderIssue !== undefined }
  get standalone() { return this.resources.find(r => r.copy) }
  get name() { return this.root?.name ?? this.standalone?.filename ?? '' }

  constructor(engine: Engine, storage: Store | undefined) {
    this.resources = packages.map(mod => new Resource(mod, engine))
    this.storage = storage
  }
  resource(mod: PackageId) { return this.resources.find(r => r.mod === mod)! }
  scope(mod?: Mod) {
    if (mod === 'skillIcons' || mod === 'triggers' || mod === 'systemMessages') return []
    if (!mod) return this.standalone ? [this.standalone] : this.resources
    if (this.standalone && owns(mod, this.standalone.mod)) return [this.standalone]
    return this.resources.filter(r => owns(mod, r.mod))
  }

  private async run(label: string, job: () => Promise<void>) {
    if (this.active) return
    this.active = true
    const el = $('#busy')
    if (label) { el.hidden = false; el.textContent = label; $('#shell').inert = true }
    try { await job() }
    finally {
      this.active = false
      el.hidden = true
      $('#shell').inert = false
    }
  }
  private async remember() {
    try { await this.storage?.remember(this.root) }
    catch { notice(tr('Браузер не запомнил папку. При следующем открытии выберите её заново.',
      'This browser could not remember your folder. Select it again next time.'), true) }
  }
  private async reset() {
    this.folderIssue = undefined
    this.datOnly = false
    this.iconLog = noIcons
    this.appliedIcons = undefined
    this.messages.reset()
    this.deferred.clear()
    for (const r of this.resources) {
      const wasOpen = r.connected
      r.clear()
      if (wasOpen) await r.open()
    }
  }
  // The remembered handle belongs to the installation, never to an individual
  // package. Do not retain live previews after losing access, or discard the
  // handle and its journals just because the browser needs another user gesture.
  private async unavailable(issue: 'permission' | 'missing') {
    if (this.folderIssue === issue) return
    await this.reset()
    this.folderIssue = issue
    this.changed()
  }
  async restoreDirectory() {
    try { this.root = await this.storage?.directory() as Directory | undefined }
    catch (e) { notice(problem(e), true) }
  }
  // Heavy packages are not inputs to unrelated editors. Keep any active
  // journal available to restore a previously applied set in full.
  async loadNeeded() {
    const root = this.root
    if (!root || this.active || this.needsReconnect) return
    const marker = this.resource('marker')
    if (marker.view && !marker.view.history.length && !marker.blocked && !this.needsPackage(marker)) {
      // Leaving an unmodified preview should release its 102 MiB buffer.
      marker.clear()
      this.deferred.add(marker)
      await marker.open()
      if (this.root !== root || this.active || this.needsReconnect) return
    }
    if (![...this.deferred].some(this.needsPackage) && !this.messages.needsCheck(this.needsMessages())) return
    await this.run(tr('Проверка файлов…', 'Checking files…'), () => this.check(root, false, false, true))
  }
  private async check(root: Directory, ask: boolean, force = false, onlyDeferred = false) {
    let datOnly = false
    try {
      if (!await allow(root, 'read', ask)) return this.unavailable('permission')
      try { await root.getDirectoryHandle('SysTextures') }
      catch (e) {
        if (!(e instanceof DOMException) || e.name !== 'NotFoundError') throw e
        // A DAT-only installation can be used without the texture packages.
        await root.getDirectoryHandle('Scryde')
        datOnly = true
      }
    } catch (e) {
      return this.unavailable(e instanceof DOMException && (e.name === 'NotFoundError' ||
        e.name === 'TypeMismatchError') ? 'missing' : 'permission')
    }
    let changed = force || this.needsReconnect || this.datOnly !== datOnly
    this.datOnly = datOnly
    this.folderIssue = undefined
    if (!onlyDeferred) {
      const log = await inspectIcons(root)
      // An explicit refresh after a launcher update should permit a fresh
      // build, even if the updater left the studio journal untouched.
      if (ask || log.revision !== this.iconLog.revision || log.state !== this.iconState) {
        this.iconLog = log
        this.appliedIcons = undefined
        this.iconRevision++
        changed = true
      }
    }
    for (const r of this.resources) {
      if (onlyDeferred && !this.deferred.has(r)) continue
      let resetWorker = r.connected
      try {
        if (!r.connected && !r.blocked && !this.needsPackage(r)) {
          const journal = r.mod === 'marker' ? await r.ops.hasHistory(root) :
            !!r.issue || await r.ops.hasUnverifiedChanges(root)
          if (!journal) {
            if (r.issue) { r.clear(); changed = true }
            this.deferred.add(r)
            continue
          }
        }
        this.deferred.delete(r)
        const next = await r.ops.inspect(root)
        if (r.view?.revision === next.revision && r.view.currentHash === next.currentHash) continue
        resetWorker = true
        await r.load(next)
        changed = true
      } catch (e) {
        // The user can revoke read permission while we inspect the folder.
        // Do not mistake an individually inaccessible file for folder denial.
        if (e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError') &&
            !await allow(root, 'read', false).catch(() => false)) return this.unavailable('permission')
        let unverified = r.blocked || !!r.view?.canRestore
        // A launcher can remove a previously managed package between
        // sessions. Missing unrelated packages must still be optional.
        try { unverified = await r.ops.hasUnverifiedChanges(root) || unverified }
        catch { unverified = true }
        if (!r.connected && r.issue && problem(r.issue) === problem(e) && r.unverified === unverified) continue
        r.clear()
        r.unverified = unverified
        r.issue = e
        // A failed load can leave a partially opened package in the worker.
        if (resetWorker) await r.open()
        changed = true
      }
    }
    // A background refresh can overlap a language switch or editor change.
    // Never let an earlier request supply the next language's preview.
    if (!onlyDeferred || this.messages.needsCheck(this.needsMessages())) {
      do {
        changed = await this.messages.check(root,this.needsMessages()) || changed
      } while (this.messages.needsCheck(this.needsMessages()))
      if (this.messages.issue && !await allow(root,'read',false).catch(() => false))
        return this.unavailable('permission')
    }
    if (changed) this.changed()
  }
  reconnect() {
    return this.folderIssue === 'missing' ? this.choose() : this.refresh()
  }
  async refresh(ask = true) {
    if (!this.root || this.active) return
    const root = this.root
    await this.run(ask ? tr('Проверка файлов…', 'Checking files…') : '', () => this.check(root, ask))
  }
  async choose() {
    if (!pick) {
      notice(tr('Выбор папки недоступен. Откройте отдельный UTX и скачайте результат.',
        'Folder selection is unavailable. Open a UTX file to download the result.'))
      $('#open').click()
      return
    }
    await this.run(tr('Выберите папку Scryde…', 'Select your Scryde folder…'), async () => {
      let root
      try { root = await pick.call(window, { mode: 'read' }) }
      catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return; throw e }
      await this.reset()
      this.root = root
      // The directory picker already requested read permission.
      await this.check(root, false, true)
      await this.remember()
    })
  }
  async file(file: File, preferred?: Mod) {
    const resource = this.resources.find(r => r.filename.toLowerCase() === file.name.toLowerCase())
    if (!resource || file.size > gameLimit) throw failure(
      'Выберите поддерживаемый пакет UTX или ui.ugx под исходным именем, до 192 МиБ.',
      'Select a supported UTX package or ui.ugx with its original name, up to 192 MiB.')
    await this.run(tr('Проверка файла…', 'Checking file…'), async () => {
      this.root = undefined
      await this.reset()
      await this.remember()
      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        await resource.open(bytes)
        resource.copy = bytes
      } catch (e) {
        resource.issue = e
        await resource.open()
      }
      this.changed()
    })
    return preferred && owns(preferred, resource.mod) ? preferred : editorFor(resource.mod)
  }
  async forget() {
    await this.run(tr('Отключение…', 'Disconnecting…'), async () => {
      this.root = undefined
      await this.remember()
      await this.reset()
      this.changed()
    })
  }
  async download(set: Snapshot) {
    const resource = this.standalone
    const bytes = resource?.copy
    if (!resource || !bytes || resource.blocked) throw failure('Откройте отдельный UTX.', 'Open a standalone UTX file.')
    if (resource.missingHighlights(set).length) throw failure(
      'В файле нет совместимой серии для выбранной подсветки.', 'Selected highlight track is unavailable in this file.')
    if (resource.missingMacros(set)) throw failure(
      'В файле нет совместимых иконок макросов.', 'No compatible macro icons in this file.')
    await this.run(tr('Подготовка файла…', 'Preparing file…'), async () => {
      download(resource.filename, resource.usesBase(set) ? bytes : await resource.build(set))
    })
  }

  banner(set: Snapshot, only?: Mod) {
    if (this.root && this.folderIssue) {
      const missing = this.folderIssue === 'missing'
      const name = esc(this.root.name)
      const message = missing ?
        tr(`В папке «${name}» не найдены SysTextures или Scryde.`, `Neither SysTextures nor Scryde was found in “${name}”.`) :
        tr(`Подтвердите доступ к папке «${name}».`, `Allow access to the “${name}” folder.`)
      const action = missing ? button('folder', tr('Выбрать папку', 'Choose folder'), 'secondary') :
        button('refresh', tr('Подключить заново', 'Reconnect'), 'secondary')
      return `<div class="package-warning folder-warning" data-folder-access><span>${message}</span>${action}</div>`
    }
    const connected = this.resources.some(r => r.connected) || !!this.messages.view ||
      only === 'systemMessages' || this.datOnly
    const visible = this.resources.filter(r => {
      if (r.issue && this.root && connected && !r.required(set) && !r.unverified) return false
      return !only || owns(only, r.mod) || r.required(set) || r.blocked
    })
    const issues = visible.filter(r => r.issue)
    const together = this.root && issues.length > 1
    const alerts: string[] = []
    const messages = this.messages
    if (messages.issue && (messages.unverified || only === 'systemMessages' || set.systemMessagesEnabled)) {
      const retry = button('refresh', tr('Проверить заново', 'Check again'), 'secondary')
      alerts.push(`<div class="package-warning" data-package="systemMessages"><b>${messages.filename}</b><span>${esc(problem(messages.issue))}</span>${retry}</div>`)
    }
    if (messages.interrupted) {
      const info = this.interruption(!!messages.view?.canRecover,'-messages')
      alerts.push(`<div class="package-warning" data-package="systemMessages"><b>${messages.filename}</b>${info}</div>`)
    }
    if (this.iconState === 'pending' || this.iconState === 'error') {
      const pending = this.iconState === 'pending'
      const info = pending ?
        tr('Запись файлов умений прервалась. Верните файлы к состоянию перед операцией.',
          'The skill update was interrupted. Restore the files to their previous state.') :
        tr('Не удалось прочитать журнал умений. Запись набора отключена.',
          'Could not read the skill journal. Set writes are disabled.')
      const action = pending ? button('recover-icons', tr('Отменить прерванную запись', 'Roll back interruption'), 'secondary') :
        button('refresh', tr('Проверить заново', 'Check again'), 'secondary')
      alerts.push(`<div class="package-warning" data-package="skillIcons"><b>_ProAtHome/skill-icons.json</b><span>${info}</span>${action}</div>`)
    }
    if (together) {
      const rows = issues.map(r => `<div data-package="${r.mod}"><b>${r.filename}</b> · ${this.issueText(r)}</div>`)
      const label = tr('Не удалось проверить файлы: ', 'Files that could not be checked: ') + issues.length
      const action = button('refresh', tr('Проверить заново', 'Check again'), 'secondary')
      alerts.push(`<div class="package-warning"><details><summary>${label}</summary>${rows.join('')}</details>${action}</div>`)
    }
    const repeats = new Set<Resource>()
    for (const r of visible) {
      if ((together && r.issue) || repeats.has(r)) continue
      const missing = r.missingHighlights(set)
      if (r.missingMacros(set) && !r.blocked) alerts.push(`<div class="package-warning"><b>patch.utx</b>
        <span>${tr('Нет совместимых иконок макросов. Отключите эту модификацию или выберите другой файл.',
          'No compatible macro icons. Disable this mod or choose another file.')}</span></div>`)
      if (missing.length && !r.blocked) {
        const names = missing.map(trackName).join(', ')
        const message = tr('Отключите несовместимые серии подсветки: ', 'Disable incompatible highlight tracks: ')
        alerts.push(`<div class="package-warning" data-package="${r.mod}"><b>${r.filename}</b><span>${message}${esc(names)}</span></div>`)
      }
      const last = r.view?.state === 'reset' && decoded(r.view.last)
      if (last) {
        const group = this.resetGroup(last)
        group.forEach(row => repeats.add(row))
        const label = group.length === 1 ? r.filename : tr('Файлов сброшено: ', 'Files reset: ') + group.length
        const text = tr(`Вернуть в игру набор «${esc(last.name)}»?`, `Reapply “${esc(last.name)}”?`)
        const action = button('repeat', tr('Применить повторно', 'Reapply'), 'secondary')
        alerts.push(`<div class="package-warning" data-package="${r.mod}"><b>${label}</b><span>${text}</span>${action}</div>`)
        continue
      }
      const content = this.warning(r)
      if (content) alerts.push(`<div class="package-warning" data-package="${r.mod}"><b>${r.filename}</b>${content}</div>`)
    }
    return alerts.join('')
  }
  // A set name or id alone is not enough: two packages can point to
  // different historical edits. Only combine identical saved snapshots.
  private resetGroup(set: Snapshot) {
    const key = JSON.stringify(set)
    return this.resources.filter(r => r.view?.state === 'reset' && JSON.stringify(decoded(r.view.last)) === key)
  }
  private issueText(r: Resource) {
    return (r.unverified ? tr('Не удалось проверить прошлые изменения. ', 'Previous changes could not be verified. ') : '') +
      esc(problem(r.issue))
  }
  private warning(r: Resource) {
    if (r.issue) return `<span>${this.issueText(r)}</span>` + (this.root ?
      button('refresh', tr('Проверить заново', 'Check again'), 'secondary') : button('file', tr('Выбрать файл', 'Choose file'), 'secondary'))
    const d = r.view
    if (!d) return ''
    if (d.state === 'interrupted') return this.interruption(d.canRecover,'')
    return ''
  }
  private interruption(canRecover:boolean, suffix:''|'-messages') {
    return canRecover ?
      tr('<span>Прошлая операция прервалась. Можно сверить результат без повторной записи файла.</span>',
        '<span>The last operation was interrupted. Verify the result without writing the file again.</span>') +
        button('recover' + suffix, tr('Сверить журнал', 'Reconcile log'), 'secondary') :
      tr('<span>Файл изменился после прерванной записи. Результат неизвестен. Запись отключена.</span>',
        '<span>The file changed after an interrupted write. The outcome is unknown. Writing is disabled.</span>') +
        button('archive' + suffix, tr('Разобрать прерывание', 'Review interruption'), 'secondary')
  }

  async change(request: Action | MessageAction | 'restore-all' | 'restore-icons' | 'recover-icons', set: Snapshot, explicit?: PackageId) {
    const root = this.root
    if (!root || this.active || this.needsReconnect) throw failure('Подключите папку и повторите действие.', 'Connect a folder and try again.')
    const all = request === 'restore-all'
    const iconOnly = request === 'restore-icons' || request === 'recover-icons'
    const messageOnly = isMessageAction(request)
    const fullSet = all || (request === 'apply' && !explicit)
    const log = this.iconLog
    if (fullSet && (log.state === 'pending' || log.state === 'error')) throw failure(
      'Сначала проверьте журнал умений.', 'Resolve the skill journal first.')
    if (iconOnly && explicit) throw staleIconLog()
    const icons: IconAction | null = request === 'recover-icons' ? 'recover' :
      all || request === 'restore-icons' ? log.state === 'installed' ? 'restore' : null :
      fullSet ? this.iconChange(set) : null
    if (icons === 'recover' && log.state !== 'pending') throw staleIconLog()
    const action: Action = all || iconOnly ? 'restore' : messageOnly ? messageActions[request] : request
    const messages = this.messages
    const messageView = messages.view
    const messageFile = messages.filename
    const messageJob = messageOnly ? messageActions[request] :
      all ? (messages.canRestore ? 'restore' : null) : fullSet ? messages.change(set) : null
    if ((messageOnly && (explicit || !messageView)) || (fullSet && !all && messages.blocked(set))) throw failure(
      'Проверьте системные сообщения: ' + messageFile, 'Check system messages: ' + messageFile)
    if (all && (explicit || this.resources.some(r => r.blocked) || messages.unverified || messages.interrupted)) throw failure(
      'Сначала проверьте файлы с незавершёнными изменениями.', 'Resolve the unverified files before restoring everything.')
    const scope = explicit && action === 'apply' && this.resource(explicit).view?.state === 'reset'
      ? this.resetGroup(set) : explicit ? [this.resource(explicit)] : this.resources
    const pending = plan(scope, set)
    if (action === 'apply' && pending.blocked) throw failure(
      'Проверьте файлы включённых модификаций.', 'Check the files of the enabled mods.')
    const selected = all ? scope.filter(r => r.view?.canRestore) :
      action === 'apply' ? pending.changes : explicit ? scope : []
    if (!selected.length && !icons && !messageJob) { notice(tr('Нет изменений для записи.', 'No changes to write.')); return }
    const jobs = selected.map(r => {
      if (!r.view) throw failure('Проверьте папку игры.', 'Check your game folder.')
      return { r, d: r.view, kind: action === 'apply' ? r.changeFor(set)! : action }
    })
    const writes = action === 'apply' || action === 'undo' || action === 'restore'
    const title = writes ? tr('Игра точно закрыта?', 'Is the game closed?') :
      action === 'archive' ? tr('Отложить операцию', 'Set aside operation') :
      tr('Сверить журнал', 'Reconcile log')
    const details: Record<Action, string> = {
      archive: tr('Текущий файл не совпадает ни с начальным, ни с ожидаемым результатом. Предыдущий журнал сохраним в _ProAtHome/interruptions, а операцию оставим неподтверждённой. Игровой файл не изменится.',
        'The file matches neither the starting version nor the expected result. The previous log will be saved in _ProAtHome/interruptions. The operation will remain unconfirmed. The game file will not change.'),
      undo: tr('Будет возвращён файл непосредственно перед последним применением. Настройки набора останутся в браузере.',
        'Restore the file as it was just before the last change. Your sets will stay in this browser.'),
      restore: tr('Вернём исходное состояние указанных файлов. Настройки набора сохранятся.',
        'Restore the listed files to their previous base. Your set settings will be kept.'),
      recover: tr('Сверим контрольные суммы и завершим запись журнала. Игровой файл не изменится.',
        'Verify the checksums and finish updating the log. The game file will not change.'),
      apply: explicit ? tr(`Вернём набор «${esc(set.name)}» для указанных файлов.`, `Reapply “${esc(set.name)}” to the listed files.`) :
        tr(`Применим набор «${esc(set.name)}» целиком. Сохраним резервные копии изменяемых файлов.`,
          `Apply the entire “${esc(set.name)}” set. Files will be backed up before writing.`),
    }
    const restore = (!icons || icons === 'restore') && (!messageJob || messageJob === 'restore') &&
      jobs.every(job => job.kind === 'restore')
    let body = jobs.map(({ r, d, kind }) => {
      const path = `${esc(root.name)} / SysTextures / ${r.filename}`
      if (jobs.length > 1 || icons || messageJob) {
        const label = kind === 'restore' ? tr('Вернуть исходный файл', 'Restore base file') : r.contents(set)
        return `<div class="target"><strong>${label}</strong>${path}</div>`
      }
      return `<p class="target">${path}</p>${kind === 'archive' ? `<code>${d.currentHash}</code>` : ''}`
    }).join('')
    if (messageJob) {
      const label = messageJob === 'restore' ? tr('Вернуть исходные сообщения', 'Restore base messages') :
        modTitle('systemMessages')
      body += `<div class="target"><strong>${label}</strong>${esc(root.name)} / Scryde / ${messageFile}</div>`
      if (messageJob === 'archive') body += `<code>${messageView?.currentHash}</code>`
    }
    const edits = skillEdits(set)
    if (icons) {
      const desired = icons === 'apply' ? edits : undefined
      const applying = iconPaths(noIcons, desired)
      for (const file of iconPaths(log, desired)) {
        const content = file === paths.dat ?
          [desired?.skills.length && modTitle('skillIcons'),desired?.triggers?.length && modTitle('triggers')].filter(Boolean).join(' · ') :
          file === paths.talents ? tr('Иконки талантов','Talent icons') : modTitle('skillIcons')
        const label = icons === 'recover' ? tr('Отменить прерванную запись', 'Roll back interruption') :
          applying.includes(file) ? content : tr('Вернуть исходное состояние', 'Restore base')
        body += `<div class="target"><strong>${label}</strong>${esc(root.name)} / ${esc(file.replace('/', ' / '))}</div>`
      }
    }
    const description = icons === 'recover' ?
      tr('Проверим контрольные суммы и вернём состояние перед незавершённой записью умений.',
        'Verify the checksums and restore the state before the interrupted skill update.') :
      details[restore ? 'restore' : action]
    const ok = await dialog(title, `<p>${description}</p>${body}`,
      writes ? tr('Да', 'Yes') : title, { confirmFirst: writes })
    if (!ok || this.active) return
    if (root !== this.root || ((icons || fullSet) && this.iconLog !== log) || jobs.some(({ r, d }) => r.view !== d) ||
        ((messageJob || fullSet) && (messageView !== messages.view || messageFile !== messages.filename)) ||
        (all && this.resources.some(r => r.blocked || !!r.view?.canRestore !== selected.includes(r)))) throw failure(
      'Состояние клиента изменилось. Проверьте файлы заново.', 'Game files changed. Check them again.')
    if (!navigator.locks) throw failure('Запись в папку недоступна. Откройте UTX отдельно.', 'Folder writes are unavailable. Open a UTX file separately.')
    await this.run(tr('Проверка доступа…', 'Checking permissions…'), async () => {
      if (!await allow(root, 'readwrite', true)) {
        if (!await allow(root, 'read', false).catch(() => false)) return this.unavailable('permission')
        throw failure('Нет разрешения на запись в клиент.', 'No write access to the game folder.')
      }
      const completed: string[] = []
      let writing = false
      let prepared: Awaited<ReturnType<MessageClient['prepare']>> | undefined
      try {
        // Keep the existing lock name for compatibility with already open studio tabs.
        await navigator.locks.request('pro-at-home:cooldown', { ifAvailable: true }, async lock => {
          if (!lock) throw failure('В другой вкладке уже идёт запись.', 'Another tab is writing to the game folder.')
          $('#busy').textContent = tr('Проверка и сохранение…', 'Checking and saving…')
          const outputs = new Map<Resource, Uint8Array>()
          for (const { r, kind } of jobs) if (kind === 'apply') outputs.set(r, await r.build(set))
          if (messageJob === 'apply' || messageJob === 'restore') {
            $('#busy').textContent = tr('Подготовка сообщений…', 'Preparing messages…')
            prepared = await messages.prepare(root,messageJob,set)
          }
          // Finish every build and verify every backup in a mixed set before
          // publishing the first game file. Each group has its own recovery log.
          const preflight = async () => {
            if (fullSet) await messages.verify(root,!!messageJob || (!all && set.systemMessagesEnabled))
            if (jobs.length > 1 || icons || messageJob) {
              for (const { r, d } of jobs) {
                const current = await r.ops.inspect(root)
                if (current.currentHash !== d.currentHash || current.revision !== d.revision) {
                  throw failure('Файл или журнал изменился: ' + r.filename, 'File or journal changed: ' + r.filename)
                }
              }
              $('#busy').textContent = tr('Проверка резервных копий…', 'Verifying backups…')
              for (const { r, d } of jobs) await r.ops.stageBackup(root, d)
            }
          }
          if (icons) {
            $('#busy').textContent = tr('Подготовка файлов умений…', 'Preparing skill files…')
            const result = await deployIcons(root, log.revision, icons, edits, async () => {
              await preflight()
              $('#busy').textContent = tr('Сохранение файлов умений…', 'Saving skill files…')
              writing = true
            })
            this.iconLog = result.status
            this.appliedIcons = icons === 'apply' ? edits : undefined
            if (result.written.length || icons === 'recover') this.iconRevision++
            completed.push(...result.written)
          } else {
            // Detect another tab changing the set while the confirmation was visible,
            // even if this tab originally had no icon work.
            if (fullSet) {
              const latest = await inspectIcons(root)
              if (latest.state !== log.state || latest.revision !== log.revision) throw staleIconLog()
            }
            await preflight()
          }
          writing = true
          for (const { r, d, kind } of jobs) {
            $('#busy').textContent = tr('Сохранение: ', 'Saving: ') + r.filename
            let next: deploy.Deployment
            switch (kind) {
              case 'archive': next = await r.ops.archiveInterrupted(root, d); break
              case 'restore': next = await r.ops.restore(root, d); break
              case 'undo': next = await r.ops.undo(root, d); break
              case 'recover': next = await r.ops.recover(root, d); break
              case 'apply': next = await r.ops.apply(root, d, outputs.get(r)!, snapshot(set)); break
            }
            outputs.delete(r)
            completed.push(r.filename)
            await r.load(next)
          }
          if (messageJob) {
            $('#busy').textContent = tr('Сохранение: ', 'Saving: ') + messageFile
            if (messageJob === 'apply' || messageJob === 'restore') {
              if (await prepared!.commit()) completed.push(messageFile)
              prepared!.close()
              prepared = undefined
            } else {
              await messages.reconcile(root,messageJob)
              if (messageJob === 'undo') completed.push(messageFile)
            }
            await messages.check(root,true)
          }
          this.changed()
          notice(icons === 'recover' ? tr('Прерванная запись умений отменена.', 'Interrupted skill update rolled back.') :
            action === 'archive' ? tr('Журнал архивирован. Игровой файл не изменён.', 'Log archived. The game file was not changed.') :
            action === 'recover' ? tr('Журнал сверен.', 'Log reconciled.') :
            action === 'undo' ? tr('Последнее изменение отменено.', 'Last change undone.') :
            restore ? tr('Восстановление завершено.', 'Restore complete.') :
            tr('Набор применён.', 'Set applied.'))
        })
      } catch (e) {
        await this.check(root, false, true)
        if (completed.length) throw failure(
          'Уже записано: ' + completed.join(', ') + '. Проверьте остальные файлы. ' + problem(e),
          'Already written: ' + completed.join(', ') + '. Check the remaining files. ' + problem(e))
        if (!writing && e instanceof DOMException && e.name === 'QuotaExceededError') throw failure(
          'Недостаточно места для сохранения. Файлы игры не изменены.',
          'Not enough storage. No game files were changed.')
        throw e
      } finally { prepared?.close() }
    })
  }
}
