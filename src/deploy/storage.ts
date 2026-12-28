import { failure } from '../messages.ts'
import { cooldownProfile, isSystemMessageProfile, vitalityProfile, type Profile } from './profiles.ts'
import { digest, replace } from './files.ts'
export { digest } from './files.ts'

// File names never come from the user's set, from an object name or a journal path.
const folder = '_ProAtHome'
// This is an allocation limit, not a package version check. Only the format
// reader can decide if a client update preserved the required entries.
export const gameLimit = 192 * 1024 * 1024
// patch.utx can carry 114 re-editable 32px icons (up to ~1.3 MiB per
// snapshot). Allow room for their history without relaxing other profiles.
export const journalLimit = (profile: Profile) => (profile === vitalityProfile ? 32 : 8) * 1024 * 1024

type Root = FileSystemDirectoryHandle
type Bytes = Uint8Array<ArrayBuffer>
export const staleError = () => failure(
  'Файл или журнал изменился. Обновите состояние папки и проверьте результат.',
  'The file or journal has changed. Refresh the folder and check the result.')

async function read(handle: FileSystemFileHandle, limit: number) {
  const file = await handle.getFile()
  if (file.size > limit) throw failure('Слишком большой файл: ' + file.name, 'File too large: ' + file.name)
  const bytes = new Uint8Array(await file.arrayBuffer())
  return { bytes, hash: await digest(bytes) }
}

const gameFolder = (profile: Profile) => isSystemMessageProfile(profile) ? 'Scryde' : 'SysTextures'

async function game(root: Root, profile: Profile) {
  const dir = await root.getDirectoryHandle(gameFolder(profile))
  return dir.getFileHandle(profile.filename)
}

export async function readGame(root: Root, profile: Profile) {
  try {
    return await read(await game(root, profile), gameLimit)
  } catch (error) {
    if (missing(error)) {
      const path = gameFolder(profile) + '/' + profile.filename
      throw failure('Не найден ' + path + ' в выбранной папке.', path + ' was not found in the selected folder.')
    }
    throw error
  }
}

function missing(error: unknown) {
  return error instanceof DOMException && error.name === 'NotFoundError'
}

export async function readLog(root: Root, profile: Profile) {
  try {
    const dir = await root.getDirectoryHandle(folder)
    return await read(await dir.getFileHandle(profile.logName), journalLimit(profile))
  } catch (error) {
    if (!missing(error)) throw error
    return { bytes: new Uint8Array(), hash: '' }
  }
}

async function recoveryFolder(root: Root, profile: Profile, category: 'backups' | 'interruptions', create: boolean) {
  const parent = await root.getDirectoryHandle(folder, { create })
  const dir = await parent.getDirectoryHandle(category, { create })
  return profile.namespace ? dir.getDirectoryHandle(profile.namespace, { create }) : dir
}

/** Preserve an ambiguous journal exactly, without declaring its pending write successful. */
export async function archiveLog(root: Root, revision: string, profile: Profile) {
  const raw = await readLog(root, profile)
  if (!revision || raw.hash !== revision) throw staleError()
  const dir = await recoveryFolder(root, profile, 'interruptions', true)
  const handle = await dir.getFileHandle(raw.hash + '.json', { create: true })
  if (!(await handle.getFile()).size) {
    await replace(handle, raw.bytes, async () => {
      if ((await handle.getFile()).size || (await readLog(root, profile)).hash !== revision) throw staleError()
    })
  }
  if ((await read(handle, journalLimit(profile))).hash !== revision) throw failure(
    'Не удалось проверить архив журнала.',
    'Could not verify the journal archive.')
}

async function backupFile(root: Root, hash: string, create: boolean, profile: Profile) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw failure('Неверный адрес резервной копии.', 'Invalid backup location.')
  const copies = await recoveryFolder(root, profile, 'backups', create)
  return copies.getFileHandle(hash + '.bin', { create })
}

export async function readBackup(root: Root, hash: string, profile: Profile = cooldownProfile) {
  try {
    const copy = await read(await backupFile(root, hash, false, profile), gameLimit)
    if (copy.hash === hash) return copy.bytes
  } catch (error) {
    if (!missing(error)) throw error
  }
  throw failure(
    'Резервная копия отсутствует или повреждена: ' + hash + '.bin. Запись запрещена.',
    'Backup missing or corrupt: ' + hash + '.bin. Writing is blocked.')
}

export async function preserve(root: Root, hash: string, bytes: Bytes, profile: Profile) {
  let copy
  try {
    copy = await backupFile(root, hash, false, profile)
  } catch (error) {
    if (!missing(error)) throw error
  }
  // An interrupted first create may leave a zero-byte placeholder. Only populate it
  // with the exact current bytes for this hash. Never replace a non-empty backup.
  if (!copy || !(await copy.getFile()).size) {
    const handle = copy ?? await backupFile(root, hash, true, profile)
    await replace(handle, bytes, async () => {
      if ((await handle.getFile()).size) throw staleError()
    })
  }
  await readBackup(root, hash, profile)
}

export async function writeLog(root: Root, bytes: Bytes, expected: string, gameHash: string, profile: Profile) {
  const dir = await root.getDirectoryHandle(folder, { create: !expected })
  const handle = await dir.getFileHandle(profile.logName, { create: !expected })
  const revision = await digest(bytes)
  await replace(handle, bytes, async () => {
    const current = await readLog(root, profile)
    if (expected ? current.hash !== expected : current.bytes.length !== 0) throw staleError()
    if ((await readGame(root, profile)).hash !== gameHash) throw staleError()
  })
  if ((await readLog(root, profile)).hash !== revision) throw failure(
    'Не удалось подтвердить запись журнала.',
    'Could not verify the journal after saving.')
  return revision
}

export async function writeGame(root: Root, bytes: Bytes, revision: string, before: string, after: string, profile: Profile) {
  await replace(await game(root, profile), bytes, async () => {
    if ((await readLog(root, profile)).hash !== revision) throw staleError()
    if ((await readGame(root, profile)).hash !== before) throw staleError()
  })
  if ((await readGame(root, profile)).hash !== after) throw failure(
    'Записанный файл ' + profile.filename + ' не совпадает с результатом сборки.',
    'The saved file ' + profile.filename + ' differs from the generated file.')
}
