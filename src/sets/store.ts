import { failure } from '../messages.ts'
import { fresh, migrateDemoDefaults, parseLibrary, supported, version, type Library } from './library.ts'

const DATABASE = 'pro-at-home/workspace'
const STATE = 'state'
// The first envelope was schema 2 around the v1 set format. All subsequent
// rows preserve that offset. This is unrelated to the IndexedDB database version.
const SCHEMA = version + 1

// The envelope is private to IndexedDB. Schema 2 already replaced the demo defaults;
// upgrading its records must not reinterpret a user's imported demo as untouched.
export function readLibraryRow(raw: unknown, write: (key: 'library' | 'library-before-standard', value: unknown) => void) {
  if (!raw || typeof raw !== 'object' || !('revision' in raw) ||
      typeof raw.revision !== 'string' || !('library' in raw)) {
    throw failure('Невозможно прочитать сохранённые наборы.', 'Unable to read saved sets.')
  }
  const first = !('schema' in raw)
  const schema = first ? 2 : raw.schema
  const setVersion = typeof schema === 'number' ? schema - 1 : undefined
  if (!supported(setVersion)) throw failure(
    'Версия хранилища наборов не поддерживается.',
    'Unsupported set storage version.')
  if (schema === SCHEMA) return { schema: SCHEMA, revision: raw.revision, library: parseLibrary(raw.library) }
  const library = parseLibrary(raw.library, setVersion)
  const row = { schema: SCHEMA, revision: crypto.randomUUID(), library: first ? migrateDemoDefaults(library) : library }
  // Legacy storage has no origin flag: an imported copy can look exactly like the demo.
  // Preserve the original record if values changed, and invalidate stale tabs atomically.
  if (row.library !== library) write('library-before-standard', raw)
  write('library', row)
  return row
}

function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) throw failure(
      'В этом браузере нет доступа к локальному хранилищу.',
      'Local storage is unavailable in this browser.')
    const request = indexedDB.open(DATABASE, 1)
    let blocked = false
    request.onupgradeneeded = () => request.result.createObjectStore(STATE)
    request.onblocked = () => {
      blocked = true
      reject(failure(
        'Закройте остальные вкладки Pro at Home и обновите страницу.',
        'Close the other Pro at Home tabs and reload this page.'))
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      if (blocked) request.result.close()
      else resolve(request.result)
    }
  })
}

// No asynchronous gap between reading the token and replacing it: IndexedDB serializes
// readwrite transactions over the same store across tabs. Resolve only on transaction completion.
function transaction<T>(db: IDBDatabase, key: 'library' | 'directory', mode: IDBTransactionMode,
  action: (stored: unknown, store: IDBObjectStore) => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STATE, mode)
    const store = tx.objectStore(STATE)
    let result: T
    let cause: unknown
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(cause ?? tx.error ?? failure('Не удалось сохранить данные.', 'Could not save your data.'))
    const read = store.get(key)
    read.onsuccess = () => {
      try { result = action(read.result, store) }
      catch (error) { cause = error; tx.abort() }
    }
  })
}

export interface Store {
  load(): Promise<Library>
  save(lib: Library): Promise<void>
  directory(): Promise<FileSystemDirectoryHandle | undefined>
  remember(handle: FileSystemDirectoryHandle | undefined): Promise<void>
  close(): void
}

export async function openStore(): Promise<Store> {
  const db = await connect()
  let revision: string | undefined
  let pending = Promise.resolve()
  let closed = false
  db.onversionchange = db.onclose = () => { closed = true; db.close() }

  function enqueue<T>(job: () => Promise<T>): Promise<T> {
    if (closed) return Promise.reject(failure(
      'Хранилище закрыто. Обновите страницу.',
      'Storage is closed. Reload this page.'))
    const result = pending.then(job)
    pending = result.then(() => {}, () => {})
    return result
  }

  return {
    load: () => enqueue(async () => {
      const row = await transaction(db, 'library', 'readwrite', (raw, store) => {
        if (raw === undefined) {
          const value = { schema: SCHEMA, revision: crypto.randomUUID(), library: fresh() }
          store.add(value, 'library')
          return value
        }
        return readLibraryRow(raw, (key, value) => store.put(value, key))
      })
      revision = row.revision
      return row.library
    }),

    save: library => enqueue(async () => {
      if (!revision) throw failure('Сначала откройте наборы.', 'Open your sets first.')
      const next = crypto.randomUUID()
      await transaction(db, 'library', 'readwrite', (raw, store) => {
        if (!raw || typeof raw !== 'object' || !('revision' in raw) || raw.revision !== revision) {
          throw failure(
            'Наборы изменены в другой вкладке. Экспортируйте правки и обновите страницу.',
            'Your sets changed in another tab. Export your edits and reload this page.')
        }
        store.put({ schema: SCHEMA, revision: next, library }, 'library')
      })
      revision = next
    }),

    directory: () => enqueue(() => transaction(db, 'directory', 'readonly', raw => {
      if (raw === undefined) return
      if (!raw || typeof raw !== 'object' || !('kind' in raw) || raw.kind !== 'directory' ||
          !('getDirectoryHandle' in raw) || typeof raw.getDirectoryHandle !== 'function') {
        throw failure('Подключите папку игры заново.', 'Reconnect the game folder.')
      }
      return raw as FileSystemDirectoryHandle
    })),

    remember: handle => enqueue(() => transaction(db, 'directory', 'readwrite', (_, store) => {
      if (handle === undefined) store.delete('directory')
      else store.put(handle, 'directory')
    })),

    close() {
      closed = true
      void pending.then(() => db.close())
    },
  }
}
