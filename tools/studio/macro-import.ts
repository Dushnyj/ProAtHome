import { macroSlotCount, type MacroSlot } from '../../src/macro-icons/settings.ts'
import { macroPreview } from '../../src/macro-icons/render.ts'
import { $, esc, problem } from './dom.ts'
import { readIconPixels } from './icon-import.ts'
import { fit, paint, toText } from './icon-source.ts'
import { tr } from './i18n.ts'
import { icon } from './art.ts'

type Fit = 'fit'|'crop'|'stretch'
type Sample = Record<Fit,Uint8Array>

function opaque(src:Uint8Array,color:string) {
  const out = src.slice()
  const channels = [1,3,5].map(i => parseInt(color.slice(i,i+2),16))
  for (let i=0;i<out.length;i+=4) {
    const a = out[i+3]! / 255
    for (let k=0;k<3;k++) out[i+k] = Math.round(a*out[i+k]! + (1-a)*channels[k]!)
    out[i+3] = 255
  }
  return out
}

/** Decode one file at a time. Even with 114 high-resolution files the modal
 * retains only three 32 px options per slot. Nothing is staged on failure. */
export function importMacros(host:HTMLElement,files:File[],start:number,
  before:(slot:number)=>Uint8Array,accept:(slots:MacroSlot[])=>void) {
  const room = macroSlotCount-start+1
  if (!files.length) return
  if (files.length > room) throw new Error(tr('От выбранной ячейки помещается иконок: ',
    'Icons that fit from the selected slot: ') + room)
  files.sort((a,b) => a.name.localeCompare(b.name,'en',{numeric:true}))
  const modal = document.createElement('dialog')
  modal.className = 'mc-import'
  modal.setAttribute('aria-labelledby','mc-import-title')
  modal.innerHTML = `<h2 id="mc-import-title">${tr('Загрузка иконок','Import icons')} · ${files.length}</h2>
    <div class="mc-fit"><select data-import-fit aria-label="${tr('Масштабирование','Resize mode')}">
      <option value="fit">${tr('Вписать','Fit')}</option><option value="crop">${tr('Обрезать','Crop')}</option>
      <option value="stretch">${tr('Растянуть','Stretch')}</option></select>
      <label><input type="checkbox" data-matte>${tr('Подложка','Backdrop')}</label>
      <input type="color" value="#181923" data-matte-color aria-label="${tr('Цвет подложки','Backdrop colour')}"></div>
    <div class="mc-files"></div><p role="status"></p>
    <div class="actions"><button class="secondary" data-import-cancel>${tr('Отмена','Cancel')}</button>
      <button class="primary" data-import-done disabled>${tr('Вставить','Insert')}</button></div>`
  host.append(modal)
  const list = $('.mc-files',modal)
  const status = $('[role=status]',modal)
  const done = $<HTMLButtonElement>('[data-import-done]',modal)
  const mode = $<HTMLSelectElement>('[data-import-fit]',modal)
  const matte = $<HTMLInputElement>('[data-matte]',modal)
  const color = $<HTMLInputElement>('[data-matte-color]',modal)
  const images:Sample[] = []
  let result:MacroSlot[] = []
  let frame = 0
  function draw() {
    if (!modal.open || images.length !== files.length) return
    let transparent = false, missing = false
    result = images.map((image,i) => {
      const source = image[mode.value as Fit]
      const rgba = matte.checked ? opaque(source,color.value) : source
      transparent ||= rgba.some((v,j) => j%4===3 && v<255)
      const preview = macroPreview(rgba)
      const empty = !preview.some((v,j) => j%4===3 && !!v)
      missing ||= empty
      const row = list.children[i]!
      row.classList.toggle('amber',empty)
      paint($('[data-output]',row),preview)
      return {slot:start+i,image:toText(rgba)}
    })
    status.textContent = missing ? tr('Иконка полностью прозрачна. Добавьте подложку или замените файл.',
      'An icon is fully transparent. Add a backdrop or replace the file.') : transparent ?
      tr('DXT1 сохраняет только полностью прозрачные или непрозрачные пиксели.',
        'DXT1 stores fully transparent or fully opaque pixels only.') : ''
    status.classList.toggle('amber',missing)
    done.disabled = missing
  }
  async function load() {
    for (const [i,file] of files.entries()) {
      status.textContent = tr('Чтение: ','Reading: ') + (i+1) + ' / ' + files.length
      try {
        const {width,height,data} = await readIconPixels(file)
        if (!modal.open || !host.isConnected) return
        const pixels = {width,height,rgba:new Uint8Array(data.buffer,data.byteOffset,data.byteLength)}
        images.push({fit:fit(pixels,32,'fit',true),crop:fit(pixels,32,'crop',true),stretch:fit(pixels,32,'stretch',true)})
        const row = document.createElement('div')
        row.innerHTML = `<b>#${start+i}</b><canvas data-before></canvas>${icon('next')}<canvas data-output></canvas>
          <span>${esc(file.name)}<small>${width} × ${height}</small></span>`
        paint($('[data-before]',row),before(start+i))
        list.append(row)
      } catch (e) {
        status.classList.add('amber')
        status.textContent = file.name + ': ' + problem(e)
        return
      }
    }
    draw()
  }
  mode.onchange = matte.onchange = draw
  color.oninput = () => {
    matte.checked = true
    done.disabled = true
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(draw)
  }
  $('[data-import-cancel]',modal).onclick = () => modal.close()
  done.onclick = () => { modal.close(); accept(result) }
  modal.onclose = () => { cancelAnimationFrame(frame); modal.remove() }
  modal.showModal()
  void load()
}
