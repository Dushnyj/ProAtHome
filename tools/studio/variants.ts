import type { Settings } from '../../src/cooldown/settings.ts'
import { tr } from './i18n.ts'
import { $, problem } from './dom.ts'
import type { Engine } from './engine.ts'

// Compare like with like: the same skill and the same instant in each row.
// At 40% elapsed, the elapsed and remaining examples are visually distinct.
const progress = 144, peak = 362
type PreviewGroup = 'style' | 'numbers' | 'finish'
export const variants = () => ({
  style: {
    none: tr('Выкл', 'Off'), radial: tr('Стандартно', 'Default'), outline: tr('Контур', 'Outline'),
    horizon: tr('Горизонт', 'Horizon'), shutter: tr('Затвор', 'Shutter'),
  },
  numbers: { none: tr('Выкл', 'Off'), remaining: tr('Осталось', 'Remaining'), elapsed: tr('Прошло', 'Elapsed') },
  finish: { none: tr('Выкл', 'Off'), original: tr('Стандартно', 'Default'), glow: tr('Свечение', 'Glow'), flash: tr('Вспышка', 'Flash'), outline: tr('Рамка', 'Frame') },
} satisfies { [K in PreviewGroup]: Record<Settings[K], string> })

function examples(s: Settings) {
  const groups = variants()
  const tiles: { id: string; settings: Settings; frame: number }[] = []
  for (const style of Object.keys(groups.style) as Settings['style'][]) {
    tiles.push({ id: 'style-' + style, settings: { ...s, style, numbers: 'none' }, frame: progress })
  }
  for (const numbers of Object.keys(groups.numbers) as Settings['numbers'][]) {
    tiles.push({ id: 'numbers-' + numbers, settings: { ...s, numbers }, frame: progress })
  }
  for (const finish of Object.keys(groups.finish) as Settings['finish'][]) {
    tiles.push({ id: 'finish-' + finish, settings: { ...s, finish }, frame: peak })
  }
  return tiles
}

// Bound the work while dragging a slider: one batch in flight and only its newest successor.
// Never update the controls of a subsequently opened set or package.
export class VariantPreviews {
  private root: HTMLElement
  private engine: Engine
  private pending: Settings | undefined
  private requested: Settings | undefined
  private busy = false

  constructor(root: HTMLElement, engine: Engine) {
    this.root = root
    this.engine = engine
  }

  update(settings: Settings) {
    if (this.requested === settings) return
    this.root.dataset.rendered = 'false'
    this.requested = this.pending = settings
    if (!this.busy) void this.paint()
  }

  private async paint() {
    this.busy = true
    try {
      while (this.pending && this.root.isConnected) {
        const s = this.pending
        this.pending = undefined
        const batch = await Promise.all(examples(s).map(async ({ id, settings, frame }) =>
          ({ id, bytes: await this.engine.stillImage(settings, frame) })))
        if (!this.root.isConnected || this.pending) continue
        for (const { id, bytes } of batch) {
          const canvas = $<HTMLCanvasElement>('#sample-' + id, this.root)
          const image = new ImageData(new Uint8ClampedArray(bytes), 32, 32)
          canvas.getContext('2d')!.putImageData(image, 0, 0)
        }
        this.root.dataset.rendered = 'true'
      }
    } catch (e) {
      this.requested = undefined
      if (this.root.isConnected) this.engine.report(problem(e))
    } finally { this.busy = false }
  }
}
