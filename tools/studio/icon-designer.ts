import { iconFrames, iconPositions, sameIconDesign, type IconDesign } from '../../src/skill-icons/design.ts'
import { icon } from './art.ts'
import { $, esc, option } from './dom.ts'
import { tr } from './i18n.ts'
import { plainDesign, prepareArtwork } from './icon-raster.ts'
import { paint, pixels } from './icon-source.ts'
import { batchReview, type BatchReview } from './icon-review.ts'

export interface DesignSource { label:string; design:IconDesign }

// Apply only the chosen layers. In particular, the active preview's bitmap
// must never become another skill's source.
const layers = {
  background:['background','opacity'],
  image:['scale','tint','tintColor'],
  frame:['frame','frameColor','frameWidth'],
  text:['text','textColor','textSize','position','outline','plate','plateColor'],
} as const satisfies Record<string,readonly (keyof Omit<IconDesign,'base'>)[]>
type Layer = keyof typeof layers
const layerKeys = Object.keys(layers) as Layer[]
function layerControls() {
  const names = {background:tr('Фон','Background'),image:tr('Размер и оттенок','Size and tint'),
    frame:tr('Рамка','Frame'),text:tr('Текст','Text')}
  return `<div class="sd-layers"><span>${tr('Изменить:','Change:')}</span>${layerKeys.map(key =>
    `<label><input type="checkbox" data-layer="${key}">${names[key]}</label>`).join('')}</div>`
}

type Color = 'frameColor'|'textColor'|'plateColor'|'background'|'tintColor'
type Slider = 'frameWidth'|'textSize'|'plate'|'scale'|'tint'|'opacity'
const color = (key:Color,label:string) => `<div class="sd-control"><label for="sd-${key}">${label}</label>
  <span class="color"><input type="color" id="sd-${key}" data-design="${key}">
  <input type="text" aria-label="${label} HEX" data-rgb="${key}" maxlength="7" spellcheck="false"></span></div>`
const range = (key:Slider,label:string,min=0,max=100) =>
  `<div class="sd-control"><label for="sd-${key}">${label}</label><span class="range">
  <input type="range" id="sd-${key}" data-design="${key}" min="${min}" max="${max}"><output for="sd-${key}"></output></span></div>`

function markup(name:string, choices:DesignSource[], batch?:BatchReview) {
  const frames = [tr('Нет','None'),tr('Линия','Line'),tr('Двойная','Double'),tr('Уголки','Corners'),tr('Рельеф','Bevel')]
  const positions = [
    tr('Сверху слева','Top left'),tr('Сверху','Top'),tr('Сверху справа','Top right'),
    tr('Слева','Left'),tr('По центру','Centre'),tr('Справа','Right'),
    tr('Снизу слева','Bottom left'),tr('Снизу','Bottom'),tr('Снизу справа','Bottom right'),
  ]
  return `<div class="sd-head">
    <h2 id="sd-heading">${batch ? tr('Пакетное оформление','Batch design') : tr('Оформление иконки','Icon design')} <span>· ${esc(name)}</span></h2>
    <button class="bare" data-cancel aria-label="${tr('Закрыть','Close')}">${icon('close')}</button></div>
    ${batch ? layerControls() : ''}
    <div class="sd-body">
      <div class="sd-art">
        <div class="sd-zoom"><canvas data-preview></canvas></div>
        <div class="sd-pair"><canvas data-original></canvas>${icon('next')}<canvas data-native></canvas><small>1:1</small></div>
        ${choices.length > 1 ? `<label class="sd-source">${tr('Основа','Source')}<select data-source>${choices.map((v,i) =>
          option(String(i),v.label,i===0)).join('')}</select></label>` : ''}
        <div class="sd-section sd-image">
          <h3>${tr('Изображение','Artwork')}</h3>
          ${color('background',tr('Фон','Background'))}
          ${range('opacity',tr('Непрозрачность','Opacity'))}
          <fieldset data-art-fields>
            ${range('scale',tr('Размер иконки','Icon size'),50)}
            ${color('tintColor',tr('Оттенок','Tint'))}
            ${range('tint',tr('Сила оттенка','Tint strength'))}
          </fieldset>
        </div>
      </div>
      <div class="sd-options">
        <div class="sd-section">
          <h3>${tr('Рамка','Frame')}</h3>
          <div class="sd-frames">${iconFrames.map((style,i) => `<button data-frame="${style}"><canvas></canvas>${frames[i]}</button>`).join('')}</div>
          <fieldset data-frame-fields>
            ${color('frameColor',tr('Цвет рамки','Frame colour'))}
            ${range('frameWidth',tr('Толщина','Width'),1,3)}
          </fieldset>
        </div>
        <div class="sd-section">
          <h3><label for="sd-label">${tr('Текст','Text')}</label></h3>
          <input type="text" id="sd-label" maxlength="8" data-design="text" autocomplete="off" spellcheck="false"
            placeholder="${tr('Например: +15, БФ, MP','For example: +15, HP, MP')}">
          <div class="sd-error" role="alert" hidden>${tr('Надпись не помещается. Сократите текст.','The label does not fit. Shorten it.')}</div>
          <div class="sd-control"><span>${tr('Положение','Position')}</span>
            <div class="sd-positions">${iconPositions.map((p,i) => `<button aria-label="${positions[i]}" title="${positions[i]}" data-position="${p}"></button>`).join('')}</div></div>
          ${color('textColor',tr('Цвет текста','Text colour'))}
          ${range('textSize',tr('Размер текста','Text size'),7,16)}
          <label class="sd-control">${tr('Обводка текста','Text outline')}<input type="checkbox" class="switch" data-design="outline"></label>
          ${color('plateColor',tr('Фон текста','Text background'))}
          ${range('plate',tr('Непрозрачность фона','Label opacity'))}
        </div>
      </div>
    </div>
    ${batch ? '<div class="sd-review-status"></div>' : ''}
    <div class="sd-footer">
      <button class="bare" data-reset-design>${icon('reset')}${tr('Сбросить','Reset')}</button>
      <button class="secondary" data-cancel>${tr('Отмена','Cancel')}</button>
      <button class="primary" data-done>${icon('check')}${tr('Готово','Done')}</button>
    </div>`
}

/** The modal owns a draft only. The caller still controls rank selection and shared-icon approval. */
type DisplayTransform = (rgba:Uint8Array) => Uint8Array
export function editArtwork(host:HTMLElement,name:string,choices:DesignSource[],
  accept:(design:IconDesign,rgba:Uint8Array) => void,display?:DisplayTransform) {
  openDesigner(host,name,choices,{accept,display})
}

export function editBatchArtwork(host:HTMLElement,batch:BatchReview) {
  const first = batch.groups[0]!
  openDesigner(host,tr('Иконок: ','Icons: ') + batch.groups.length,[{label:'',design:first.design}],{batch})
}

type DesignerMode = {accept:(design:IconDesign,rgba:Uint8Array) => void; display?:DisplayTransform|undefined; batch?:never} |
  {batch:BatchReview; accept?:never; display?:never}
function openDesigner(host:HTMLElement,name:string,choices:DesignSource[],mode:DesignerMode) {
  // Simulate the destination texture format only on screen. Committing a
  // compressed preview instead of the original pixels would encode it twice.
  const display = mode.display ?? (rgba => rgba)
  const initial = choices[0]!.design
  let artwork = prepareArtwork(initial)
  const modal = document.createElement('dialog')
  modal.className = mode.batch ? 'si-design sd-batch' : 'si-design'
  modal.setAttribute('aria-labelledby','sd-heading')
  modal.innerHTML = markup(name,choices,mode.batch)
  const inputs = modal.querySelectorAll<HTMLInputElement>('[data-design]')
  const done = $<HTMLButtonElement>('[data-done]',modal)
  const hex = modal.querySelectorAll<HTMLInputElement>('[data-rgb]')
  const frames = modal.querySelectorAll<HTMLButtonElement>('[data-frame]')
  const positions = modal.querySelectorAll<HTMLButtonElement>('[data-position]')
  let design = initial
  let preview:ReturnType<typeof artwork.render>
  let previous:IconDesign|undefined
  const toggles = [...modal.querySelectorAll<HTMLInputElement>('[data-layer]')]
  let base = initial
  const muted = new Map<Layer,IconDesign>()
  function patch(from = design,selected = toggles.filter(el => el.checked).map(el => el.dataset.layer as Layer)):
    Partial<Omit<IconDesign,'base'>> {
    return Object.fromEntries(selected.flatMap(layer => layers[layer].map(key => [key,from[key]])))
  }
  const review = mode.batch && batchReview(modal,mode.batch,group => {
    base = group.design
    design = {...base,...patch()}
    update(false)
  })
  for (const el of toggles) el.onchange = () => {
    const layer = el.dataset.layer as Layer
    // Toggling a layer is also a way of comparing with the original. Do not
    // throw away the user's colour, text or placement when switching it off.
    if (!el.checked) muted.set(layer,design)
    design = {...design,...patch(el.checked ? muted.get(layer) ?? design : base,[layer])}
    update()
  }
  function update(refreshList = true) {
    const newArt = !previous || previous.base !== design.base || previous.scale !== design.scale ||
      previous.tint !== design.tint || previous.tintColor !== design.tintColor ||
      previous.background !== design.background || previous.opacity !== design.opacity
    if (newArt && previous) artwork = prepareArtwork(design)
    if (!review && (!previous || previous.base !== design.base)) paint($('[data-original]',modal),display(artwork.original))
    const side = pixels(artwork.original).width
    $<HTMLFieldSetElement>('[data-art-fields]',modal).disabled = design.opacity === 100
    for (const el of inputs) {
      const key = el.dataset.design as keyof IconDesign
      const value = design[key]
      if (typeof value === 'boolean') el.checked = value
      else if (el.value.toUpperCase() !== String(value).toUpperCase()) el.value = String(value)
      if (el.type !== 'range') continue
      const n = el.valueAsNumber
      el.style.setProperty('--pos',(n-Number(el.min))*100/(Number(el.max)-Number(el.min))+'%')
      $('output',el.parentElement!).textContent = key === 'scale' ? side-2*Math.round(side*(100-n)/200)+' px' :
        key === 'textSize' || key === 'frameWidth' ? n*(side/32)+' px' : n+'%'
    }
    for (const el of hex) if (document.activeElement !== el) el.value = design[el.dataset.rgb as Color].toUpperCase()
    for (const btn of positions) btn.setAttribute('aria-pressed',String(btn.dataset.position === design.position))
    $<HTMLFieldSetElement>('[data-frame-fields]',modal).disabled = design.frame === 'none'
    for (const btn of frames) {
      const frame = btn.dataset.frame as IconDesign['frame']
      btn.setAttribute('aria-pressed',String(frame === design.frame))
      if (newArt || previous?.frameColor !== design.frameColor || previous.frameWidth !== design.frameWidth)
        paint($('canvas',btn),display(artwork.render({...design,frame,text:''}).rgba))
    }
    preview = artwork.render(design)
    previous = design
    const output = display(preview.rgba)
    paint($('[data-preview]',modal),output)
    paint($('[data-native]',modal),output)
    $('.sd-error',modal).hidden = preview.fits
    if (review) {
      if (refreshList) review.update(patch())
    } else done.disabled = !preview.fits || sameIconDesign(design,initial)
  }
  function change(key:keyof IconDesign,value:string|boolean|number) {
    for (const el of toggles) if (layers[el.dataset.layer as Layer].some(k => k === key)) el.checked = true
    design = {...design,[key]:value}
    if (key === 'tintColor' && !design.tint) design = {...design,tint:60}
    if (key === 'plateColor' && !design.plate) design = {...design,plate:75}
    if (key === 'background' && !design.opacity) design = {...design,opacity:100}
    update()
  }
  for (const el of inputs) el.oninput = () => change(el.dataset.design as keyof IconDesign,
    el.type === 'color' ? el.value.toUpperCase() : el.type === 'range' ? el.valueAsNumber :
    el.type === 'checkbox' ? el.checked : el.value)
  for (const el of hex) {
    const key = el.dataset.rgb as Color
    el.oninput = () => {
      const value = el.value.trim().replace(/^#/,'')
      if (/^[\da-f]{6}$/i.test(value)) change(key,'#'+value.toUpperCase())
    }
    el.onblur = () => { el.value = design[key].toUpperCase() }
  }
  for (const btn of frames) btn.onclick = () => change('frame',btn.dataset.frame!)
  for (const btn of positions) btn.onclick = () => change('position',btn.dataset.position!)
  const source = modal.querySelector<HTMLSelectElement>('[data-source]')
  if (source) source.onchange = () => change('base',choices[Number(source.value)]!.design.base)
  $('[data-reset-design]',modal).onclick = () => {
    muted.clear()
    for (const el of toggles) el.checked = false
    design = review ? base : plainDesign(design.base)
    update()
  }
  modal.querySelectorAll<HTMLButtonElement>('[data-cancel]').forEach(btn => btn.onclick = () => modal.close())
  if (mode.accept) done.onclick = () => {
    modal.close()
    mode.accept(design,preview.rgba)
  }
  modal.onclose = () => { review?.dispose(); modal.remove() }
  update()
  host.append(modal)
  modal.showModal()
}
