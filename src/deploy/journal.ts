import { failure } from '../messages.ts'
import { triggerDefaults, parseTriggers } from '../triggers/settings.ts'
import { messageDefaults, storedMessages } from '../sets/messages.ts'
import { macroDefaults, parseMacros } from '../macro-icons/settings.ts'
import { parseSkillIcons, skillIconDefaults } from '../skill-icons/settings.ts'
import { vitalityProfile, type Profile } from './profiles.ts'
import { digest, journalLimit, readLog, writeLog } from './storage.ts'

export interface Entry {
  at: string
  kind: 'accept' | 'apply' | 'undo' | 'restore'
  base: string
  before: string
  after: string
  snapshot: unknown | null
}

export interface Journal {
  history: Entry[] // newest first; only confirmed operations
  pending: Entry | null
}

const utf8 = new TextEncoder()
const invalid = (profile: Profile) => failure(
  'Журнал _ProAtHome/' + profile.logName + ' повреждён или несовместим. Запись запрещена.',
  'The journal _ProAtHome/' + profile.logName + ' is corrupt or incompatible. Writing is blocked.')
const hash = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

function triggerSnapshot(value: object) {
  if (!('triggers' in value) || !('triggersEnabled' in value) || typeof value.triggersEnabled !== 'boolean')
    throw failure('Неверный снимок триггеров.', 'Invalid trigger snapshot.')
  return { choices: parseTriggers(value.triggers), enabled: value.triggersEnabled }
}

function messageSnapshot(value: object) {
  if (!('systemMessages' in value) || !('systemMessagesEnabled' in value) || typeof value.systemMessagesEnabled !== 'boolean')
    throw failure('Неверный снимок системных сообщений.', 'Invalid system message snapshot.')
  const legacy = 'version' in value && value.version === 16
  return { settings: storedMessages(value.systemMessages,legacy), enabled: value.systemMessagesEnabled }
}

export function snapshotOf(value: unknown, profile?: Profile): unknown {
  // One resource can only restore its own artwork. Skill icons have a
  // separate multi-file journal; patch.utx alone owns the macro images.
  if (!isSetSnapshot(value)) return boundedSnapshot(value)
  if (!('skillIcons' in value) || !('skillIconsEnabled' in value) || typeof value.skillIconsEnabled !== 'boolean')
    return boundedSnapshot(value)
  parseSkillIcons(value.skillIcons)
  const projected = { ...value, skillIcons: skillIconDefaults, skillIconsEnabled: false }
  // Triggers and icon references live in the same separately restored DAT.
  if (value.version >= 15) {
    triggerSnapshot(value)
    Object.assign(projected, { triggers: triggerDefaults, triggersEnabled: false })
  }
  // The language-specific systemmsg DAT has its own recovery history.
  if (value.version >= 16) {
    messageSnapshot(value)
    Object.assign(projected, { systemMessages: messageDefaults, systemMessagesEnabled: false })
  }
  if (value.version === 13) return boundedSnapshot(projected)
  if (!('macros' in value) || !('macrosEnabled' in value) || typeof value.macrosEnabled !== 'boolean')
    throw failure('Неверный снимок иконок макросов.', 'Invalid macro icon snapshot.')
  const macros = parseMacros(value.macros)
  const keep = profile === vitalityProfile
  return boundedSnapshot({ ...projected, macros: keep ? macros : macroDefaults, macrosEnabled: keep && value.macrosEnabled }, profile)
}

function isSetSnapshot(value:unknown):value is {version:13|14|15|16|17} {
  return !!value && typeof value === 'object' && 'version' in value &&
    (value.version === 13 || value.version === 14 || value.version === 15 || value.version === 16 || value.version === 17)
}

// Check the original bytes on read. A projected value must not let an oversized
// or corrupted existing record escape the per-entry size limit.
function boundedSnapshot(value: unknown, profile?: Profile): unknown {
  const text = JSON.stringify(value)
  const bytes = text ? utf8.encode(text).length : 0
  // Only a valid v14+ patch snapshot can exceed the old limit, and only by
  // the exact serialized macro payload. An arbitrarily large field never fits.
  let allowance = 64 * 1024
  if (isSetSnapshot(value) && value.version >= 14) {
    if (!('macros' in value) || !('macrosEnabled' in value) || typeof value.macrosEnabled !== 'boolean')
      throw failure('Неверный снимок иконок макросов.', 'Invalid macro icon snapshot.')
    if (value.version >= 15) {
      const { choices, enabled } = triggerSnapshot(value)
      if (choices.length || enabled)
        throw failure('Чужие триггеры в журнале.', 'Unexpected triggers in a texture package journal.')
    }
    if (value.version >= 16) {
      const { settings, enabled } = messageSnapshot(value)
      if (settings !== messageDefaults || enabled)
        throw failure('Чужие системные сообщения в журнале.', 'Unexpected system messages in a texture package journal.')
    }
    const macros = parseMacros(value.macros)
    if (profile !== vitalityProfile && (macros.slots.length || value.macrosEnabled))
      throw failure('Чужие иконки макросов в журнале.', 'Unexpected macro icons in another package journal.')
    if (bytes > allowance) allowance += utf8.encode(JSON.stringify(macros)).length
  }
  if (!text || bytes > allowance) throw failure(
    'Проверьте размер описания набора.',
    'Check the size of the set description.')
  const snapshot: unknown = JSON.parse(text)
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) throw failure(
    'Неверный снимок набора.',
    'Invalid set snapshot.')
  return snapshot
}

function validate(profile: Profile, entry: Entry, previous?: Entry) {
  if (!entry || !hash(entry.before) || !hash(entry.after) || !hash(entry.base) ||
      typeof entry.at !== 'string' || !Number.isFinite(Date.parse(entry.at))) throw invalid(profile)
  if (entry.kind === 'accept') {
    if (entry.before !== entry.base || entry.after !== entry.base || entry.snapshot !== null) throw invalid(profile)
    return
  }
  if (previous && entry.base !== previous.base) throw invalid(profile)
  if (entry.before !== entry.base && entry.before !== previous?.after) throw invalid(profile)
  switch (entry.kind) {
    case 'apply':
      boundedSnapshot(entry.snapshot, profile)
      break
    case 'undo':
      if (previous?.kind !== 'apply' || previous.before !== entry.after || previous.after !== entry.before) {
        throw invalid(profile)
      }
      if (entry.snapshot !== null) boundedSnapshot(entry.snapshot, profile)
      break
    case 'restore':
      if (entry.base !== entry.after || entry.snapshot !== null) throw invalid(profile)
      break
    default: throw invalid(profile)
  }
}

// Keep the existing cooldown checksum byte-for-byte compatible. Bind new
// journals to their package so swapped files cannot authorize a recovery.
function payload(profile: Profile, { history, pending }: Journal) {
  const file = profile.journalVersion === 1 ? undefined : profile.filename
  return { file, history, pending }
}

export async function readJournal(root: FileSystemDirectoryHandle, profile: Profile) {
  const { bytes, hash: revision } = await readLog(root, profile)
  const empty: Journal = { history: [], pending: null }
  if (!revision) return { ...empty, revision }
  try {
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (data.version !== profile.journalVersion || !Array.isArray(data.history)) throw invalid(profile)
    const { history, pending }: Journal = data
    const body = payload(profile, { history, pending })
    if (data.file !== body.file) throw invalid(profile)
    const sum = await digest(utf8.encode(JSON.stringify(body)))
    if (sum !== data.sha256) throw invalid(profile)
    for (let i = history.length - 1; i >= 0; i--) validate(profile, history[i]!, history[i + 1])
    if (pending !== null) validate(profile, pending, history[0])
    return { history, pending, revision }
  } catch {
    throw invalid(profile)
  }
}

export async function saveJournal(root: FileSystemDirectoryHandle, data: Journal,
  revision: string, gameHash: string, profile: Profile) {
  const body = payload(profile, data)
  const sha256 = await digest(utf8.encode(JSON.stringify(body)))
  const bytes = utf8.encode(JSON.stringify({ version: profile.journalVersion, sha256, ...body }))
  // Moving the pending entry into history adds "null" and at most one comma.
  // Do not start a replacement that won't fit in a confirmed journal.
  if (bytes.length + (data.pending ? 5 : 0) > journalLimit(profile)) throw failure(
    'Журнал заполнен. Запись запрещена.',
    'The journal is full. Writing is blocked.')
  return writeLog(root, bytes, revision, gameHash, profile)
}
