import { frame } from 'utx-engine/frame'
import { MAX_FILE_BYTES, openUtx, UtxError, type UtxPackage } from 'utx-engine'
import type { Envelope, Reply, Request } from './protocol.ts'

let pkg: UtxPackage | undefined

const errors = {
  container: 'Неподдерживаемый контейнер UTX. Проверьте исходный файл.',
  profile: 'Неизвестный формат или имя файла. Выберите копию с исходным именем, например Icon.utx.',
  encoding: 'Неверная кодировка данных внутри пакета.',
  directory: 'Структура каталога не соответствует профилю пакета.',
  bounds: 'Файл неполный или нарушены границы данных.',
  texture: 'Не удалось проверить структуру текстуры.',
  edit: 'Не удалось применить выбранные параметры.',
  verify: 'Результат не прошёл контрольную проверку. Выгрузка отменена.',
} as const

self.onmessage = async (event: MessageEvent<Envelope<Request>>) => {
  const { id, data } = event.data
  const send = (payload: Reply, transfer: Transferable[] = []) => {
    self.postMessage({ id, data: payload }, { transfer })
  }
  try {
    if (data.type === 'open') {
      pkg = undefined
      if (data.file.size > MAX_FILE_BYTES) throw new UtxError('bounds', 'File too large')
      pkg = openUtx(data.file.name, new Uint8Array(await data.file.arrayBuffer()))
      send({ type: 'index', filename: pkg.filename, paths: pkg.textures.map(t => t.path) })
      return
    }
    if (!pkg) throw new UtxError('edit', 'No active snapshot')
    const { path, color, width } = data.selection
    const info = pkg.texture(path)
    const before = pkg.pixels(path)
    const edit = { path, image: frame(before, color, width) }
    if (data.type === 'preview') {
      const after = pkg.preview(edit)
      send({ type: 'preview', path, before, after, format: info.format, levels: info.levels.length },
        [before.rgba.buffer, after.rgba.buffer])
    } else {
      const result = pkg.build([edit])
      send({ type: 'export', filename: pkg.filename, bytes: result.bytes, changed: result.changedBytes },
        [result.bytes.buffer])
    }
  } catch (error) {
    const message = error instanceof UtxError
      ? errors[error.code] + (error.offset === undefined ? '' : ` Позиция: 0x${error.offset.toString(16)}.`)
      : 'Не удалось обработать файл. Проверьте копию и попробуйте ещё раз.'
    send({ type: 'error', message })
  }
}
