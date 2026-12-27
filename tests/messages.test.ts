import assert from 'node:assert/strict'
import { test } from 'node:test'
import { errorText } from '../src/messages.ts'
import { checkFrame } from '../src/cooldown/render.ts'
import { defaults, parseSettings } from '../src/cooldown/settings.ts'
import { fresh, importSet } from '../src/sets/index.ts'
import { readLibraryRow } from '../src/sets/store.ts'
import { readBackup, staleError } from '../src/deploy/storage.ts'

test('diagnostics keep Russian SDK messages and select English at the UI boundary', () => {
  assert.throws(() => parseSettings({ ...defaults, fontSize: -1 }), (error: unknown) => {
    assert(error instanceof Error)
    assert.equal(error.message, 'Недопустимый параметр перезарядки: fontSize')
    assert.equal(errorText(error, 'en'), 'Invalid cooldown setting: fontSize')
    assert.equal(errorText(error, 'ru'), error.message)
    return true
  })
  assert.throws(() => checkFrame(-1), (error: unknown) =>
    error instanceof RangeError && errorText(error, 'en') === 'Frame index outside the range 0–368.')
  assert.throws(() => importSet(fresh(), '{'), (error: unknown) =>
    errorText(error, 'en') === 'The file does not contain valid JSON.')
  assert.throws(() => readLibraryRow(null, () => assert.fail('Unexpected write')), (error: unknown) =>
    errorText(error, 'en') === 'Unable to read saved sets.')
})

test('blocked writes identify the backup in either language and retain distinct errors per operation', async () => {
  const hash = 'ad'.repeat(32)
  const root = { async getDirectoryHandle() { throw new DOMException('Missing', 'NotFoundError') } }
  await assert.rejects(readBackup(root as unknown as FileSystemDirectoryHandle, hash), (error: unknown) => {
    assert.equal(errorText(error, 'ru'), 'Резервная копия отсутствует или повреждена: ' + hash + '.bin. Запись запрещена.')
    assert.equal(errorText(error, 'en'), 'Backup missing or corrupt: ' + hash + '.bin. Writing is blocked.')
    return true
  })
  assert.notEqual(staleError(), staleError())
  assert.match(errorText(staleError(), 'en'), /journal has changed/)
})

test('OS and third-party diagnostics are not translated by matching their text', () => {
  const sameText = new Error(staleError().message)
  const denied = new DOMException('Permission denied', 'NotAllowedError')
  for (const language of ['ru', 'en'] as const) {
    assert.equal(errorText(sameText, language), sameText.message)
    assert.equal(errorText(denied, language), denied.message)
    assert.equal(errorText('Мой набор.json', language), 'Мой набор.json')
    assert.equal(errorText(null, language), 'null')
  }
})
