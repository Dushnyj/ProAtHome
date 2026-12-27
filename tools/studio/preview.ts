import { icon, samples } from './art.ts'
import { $, option } from './dom.ts'
import type { Engine } from './engine.ts'
import type { Outfit } from '../../src/sets/index.ts'
import type { Settings } from '../../src/cooldown/settings.ts'
import { steps } from '../../src/cooldown/profile.ts'
import { interpolate } from './motion.ts'
import { VariantPreviews } from './variants.ts'
import { tr } from './i18n.ts'

const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const sample = (index: number, original: boolean, large: boolean) =>
  `<span class="skill${large ? ' zoom' : ''}"><img class="game-pixel" alt="" src="${samples[index]!.src}"><canvas class="game-pixel" width="32" height="32" data-original="${original}"></canvas></span>`

export class Preview {
  private host: HTMLElement | undefined
  private index = 3
  private frame = 160
  private elapsed = 160 / 360 * 6000
  private duration = 6000
  private loop = true
  private playing = !still
  private raf = 0
  private previous = 0
  private engine: Engine
  private variants: VariantPreviews | undefined
  private motion: Settings | undefined
  private base = new ImageData(32, 32)
  private result = new ImageData(32, 32)
  private surfaces: { ctx: CanvasRenderingContext2D; original: boolean }[] = []

  constructor(engine: Engine) {
    this.engine = engine
    engine.changed = () => this.draw()
  }
  get skill() { return samples[this.index]!.src }
  html(demo: boolean, source: string) {
    return `<section class="pane preview" id="preview">
      <div class="preview-head"><h2>${tr('Предпросмотр', 'Preview')}</h2><span class="label">${demo ? tr('Демо', 'Demo') : '32 × 32 · DXT3'}</span></div>
      <div class="picture">
        <div class="compare">
          <div>${sample(this.index, true, true)}<span>${source}</span></div>
          <div>${sample(this.index, false, true)}<span id="result-label">${tr('Ваш вариант', 'Your version')}</span></div>
        </div>
      </div>
      <div class="player">
        <div class="skills" aria-label="${tr('Примеры в игровом размере', 'Examples at game size')}">
        ${samples.map(({ name }, i) => `<button type="button" data-sample="${i}" aria-label="${name}" title="${name}" aria-pressed="${i === this.index}">${sample(i, false, false)}</button>`).join('')}
        </div>
        <div class="timeline"><button type="button" class="bare" id="play"></button>
          <input type="range" min="0" max="368" aria-label="${tr('Кадр перезарядки', 'Cooldown frame')}" id="seek" value="${this.frame}"><output id="elapsed"></output>
        </div>
        <div class="play-options">
          <select aria-label="${tr('Длительность примера', 'Preview duration')}" id="speed">${[3, 6, 10, 30].map(n => option(String(n * 1000), n + tr(' сек', ' sec'), this.duration === n * 1000)).join('')}</select>
          <label><input id="loop" type="checkbox" ${this.loop ? ' checked' : ''}> ${tr('Повтор', 'Loop')}</label>
          <button type="button" id="end" class="bare">${icon('play')} ${tr('Готовность', 'Ready')}</button>
        </div>
      </div></section>`
  }
  clear() {
    cancelAnimationFrame(this.raf)
    this.host = undefined
    this.variants = undefined
    this.surfaces = []
    this.previous = 0
  }
  attach(set: Outfit) {
    const host = this.host = $('#preview')
    const controls = $('#controls')
    this.variants = new VariantPreviews(controls, this.engine)
    this.surfaces = Array.from(host.querySelectorAll('canvas')).map(canvas => {
      const ctx = canvas.getContext('2d')!
      return { ctx, original: canvas.dataset.original === 'true' }
    })
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-sample]')) b.onclick = () => {
      this.index = Number(b.dataset.sample)
      for (const img of controls.querySelectorAll<HTMLImageElement>('.zoom img, .variant img')) img.src = this.skill
      for (const other of host.querySelectorAll('[data-sample]')) other.setAttribute('aria-pressed', String(other === b))
    }
    const seek = $<HTMLInputElement>('#seek')
    seek.oninput = () => {
      this.playing = false
      this.frame = Number(seek.value)
      this.elapsed = this.toTime()
      this.draw()
    }
    $('#play').onclick = () => {
      if (!this.playing && this.frame === 368) this.elapsed = 0
      this.playing = !this.playing
      this.previous = 0
      this.draw()
    }
    $('#end').onclick = () => this.end()
    $('#loop').onchange = e => this.loop = (e.target as HTMLInputElement).checked
    $('#speed').onchange = e => { this.duration = Number((e.target as HTMLSelectElement).value); this.elapsed = this.toTime() }
    this.request(set)
    this.raf = requestAnimationFrame(this.animate)
  }
  request(set: Outfit, key?: keyof Settings) {
    if (key) {
      const finish = key === 'finish' || key === 'finishColor' || key === 'intensity' ||
        (key === 'thickness' && set.settings.style !== 'outline')
      if (finish || this.frame >= 360) {
        this.frame = finish ? (this.playing ? 360 : 362) : 144
        this.elapsed = this.toTime()
        this.previous = 0
      }
    }
    this.motion = (set.settings.style === 'horizon' || set.settings.style === 'shutter')
      ? set.settings : undefined
    this.engine.render(set.settings, this.frame)
    this.variants?.update(set.settings)
    this.draw()
  }
  private end() {
    this.elapsed = this.duration
    this.frame = 360
    this.previous = 0
    this.playing = true
    this.draw()
  }
  private toTime() { return this.frame < 360 ? this.duration * this.frame / 360 : this.duration + (this.frame - 360) * 60 }
  private animate = (now: number) => {
    if (this.previous && this.playing && !document.hidden) {
      const cycle = this.duration + 540
      let elapsed = this.elapsed + Math.min(now - this.previous, 100)
      if (this.loop) elapsed %= cycle
      const next = Math.min(368, Math.floor(elapsed < this.duration
        ? steps * elapsed / this.duration : steps + (elapsed - this.duration) / 60))
      if (this.engine.ready || this.engine.frame(next)) {
        this.elapsed = elapsed
        if (elapsed >= cycle) this.playing = false
        if (next !== this.frame || !this.playing || (this.motion && next < steps - 1)) {
          this.frame = next
          this.draw()
        }
        this.previous = now
      }
    } else {
      this.previous = now
    }
    this.raf = requestAnimationFrame(this.animate)
  }
  private draw() {
    if (!this.host) return
    const index = this.frame
    const base = this.engine.frame(index, true)
    const result = this.engine.frame(index)
    if (base) this.base.data.set(base)
    if (result) {
      const phase = steps * this.elapsed / this.duration - index
      const next = this.motion && this.playing && index < steps - 1 && phase > 0 && phase < 1
        ? this.engine.frame(index + 1) : undefined
      if (this.motion && next) interpolate(this.result.data, result, next, this.motion, index, phase)
      else this.result.data.set(result)
    }
    for (const { ctx, original } of this.surfaces) {
      if (original ? base : result) ctx.putImageData(original ? this.base : this.result, 0, 0)
    }
    this.host.dataset.rendered = String(this.engine.ready)
    const control = $('#play')
    const label = this.playing ? tr('Пауза', 'Pause') : tr('Воспроизвести', 'Play')
    if (control.title !== label) {
      control.title = label
      control.setAttribute('aria-label', label)
      control.innerHTML = icon(this.playing ? 'pause' : 'play')
    }
    const seek = $<HTMLInputElement>('#seek')
    seek.value = String(index)
    seek.style.setProperty('--pos', index / 368 * 100 + '%')
    $('#elapsed').textContent = Math.min(100, Math.floor(index * 100 / 360)) + '%'
  }
}
