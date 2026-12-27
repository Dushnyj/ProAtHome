import { choices, type Indicator, type State } from '../../src/targets/settings.ts'
import { frameBytes } from '../../src/targets/profile.ts'
import { icon } from './art.ts'
import { $, notice, problem } from './dom.ts'
import type { Engine } from './engine.ts'
import { tr } from './i18n.ts'
import { targetName, symbolName } from './target-labels.ts'

export function iconChoices(state: State) {
  const title = targetName(state)
  const choose = (symbol: typeof choices[number]) => `<label class="variant emblem" data-emblem="${symbol}">
    <input type="radio" name="symbol-${state}" aria-label="${symbolName(symbol)}" value="${symbol}">
    <canvas class="game-pixel" width="16" height="16" aria-hidden="true"></canvas><span>${symbol === 'custom' ? tr('Своя', 'Custom') : symbolName(symbol)}</span>${icon('check')}
  </label>`
  const upload = tr('Загрузить иконку', 'Upload icon')
  const replace = tr('Заменить изображение', 'Replace image')
  const remove = tr('Удалить изображение', 'Remove image')
  return `<div class="emblems" role="radiogroup" aria-label="${tr('Иконка', 'Icon')}: ${title}">
    <div class="emblem-options">
      ${choices.map(choose).join('')}
      <button type="button" class="emblem-upload secondary" data-upload title="${upload} · PNG, JPG, WebP" aria-label="${upload}: ${title}">
        <span>${icon('import')}</span>${tr('Загрузить', 'Upload')}
      </button>
    </div>
    <div class="emblem-custom" hidden>
      <button type="button" class="bare" data-upload title="${replace}" aria-label="${replace}: ${title}">${icon('import')}${tr('Заменить', 'Replace')}</button>
      <button type="button" class="bare danger" data-remove title="${remove}" aria-label="${remove}: ${title}">${icon('close')}${tr('Удалить', 'Remove')}</button>
    </div>
    <input type="file" accept="image/png,image/jpeg,image/webp" data-import-icon hidden>
  </div>`
}

// Repaint the selected icon immediately in the nameplate. Coalesce only the
// alternative thumbnails while dragging, and never paint an older worker reply.
export function bindChoices(panel: HTMLElement, state: State, engine: Engine, update: (patch: Partial<Indicator>) => void) {
  const root = $('.emblems', panel)
  const file = $<HTMLInputElement>('[data-import-icon]', root)
  const remove = $<HTMLButtonElement>('[data-remove]', root)
  const uploads = root.querySelectorAll<HTMLButtonElement>('[data-upload]')
  const radios = choices.map(symbol => {
    const input = $<HTMLInputElement>(`input[value="${symbol}"]`, root)
    input.onchange = () => { if (input.checked) update({ symbol }) }
    return input
  })
  let current: Indicator
  let generation = 0
  let timer: number | undefined
  let key = ''
  for (const button of uploads) button.onclick = () => file.click()
  file.onchange = async () => {
    const image = file.files?.[0]
    file.value = ''
    if (!image) return
    const before = current
    let selected = false
    root.setAttribute('aria-busy', 'true')
    root.inert = true
    try {
      const custom = await engine.importIcon(image)
      if (!root.isConnected || current !== before) return
      update({ symbol: 'custom', custom, color: null })
      selected = true
    } catch (e) {
      if (root.isConnected) notice(problem(e), true)
    } finally {
      root.inert = false
      root.removeAttribute('aria-busy')
      if (selected && root.isConnected) radios.find(input => input.checked)?.focus({ preventScroll: true })
    }
  }
  remove.onclick = () => {
    update(current.symbol === 'custom' ? { symbol: 'standard', custom: null } : { custom: null })
    $('.emblem-upload', root).focus({ preventScroll: true })
  }

  return (s: Indicator) => {
    current = s
    $('[data-emblem=custom]', root).hidden = !s.custom
    $('.emblem-custom', root).hidden = !s.custom
    $('.emblem-upload', root).hidden = !!s.custom
    for (const radio of radios) {
      radio.checked = radio.value === s.symbol
      radio.disabled = radio.value === 'custom' && !s.custom
    }
    const next = JSON.stringify([s.color, s.size, s.opacity, s.stroke, s.strokeColor, s.custom])
    if (key === next) return
    const initial = !key
    key = next
    const id = ++generation
    root.dataset.ready = 'false'
    clearTimeout(timer)
    timer = window.setTimeout(async () => {
      if (!root.isConnected) return
      try {
        const bytes = await engine.symbolImages(state, s)
        if (!root.isConnected || id !== generation) return
        for (const [i, symbol] of choices.entries()) {
          const canvas = $<HTMLCanvasElement>(`[data-emblem="${symbol}"] canvas`, root)
          const data = new Uint8ClampedArray(bytes.subarray(i * frameBytes, (i + 1) * frameBytes))
          canvas.getContext('2d')!.putImageData(new ImageData(data, 32, 32), -1, -1)
        }
        root.dataset.ready = 'true'
      } catch (e) {
        if (root.isConnected && id === generation) notice(problem(e), true)
      }
    }, initial ? 0 : 70)
  }
}
