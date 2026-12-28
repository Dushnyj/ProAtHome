import type { Outfit } from '../sets/index.ts'
import type { Client } from './client.ts'
import type { Engine } from './engine.ts'
import type { IconCatalogue } from './icon-catalogue.ts'
import { title } from './icon-labels.ts'
import { icon } from './art.ts'
import { $, notice, problem } from './dom.ts'
import { tr } from './i18n.ts'
import { previewTextures, type Side } from './theme-textures.ts'
import { skyCity } from './theme-sky.ts'
import { ScenePainter } from './scene-draw.ts'
import { effectOrigin, personalHud } from './scene-game.ts'
import { effectSheets } from './trigger-hud-art.ts'
import { demoFrames } from './trigger-hud-model.ts'

const scaleLabel = () => tr('Масштаб','Scale')
const sideLabel = () => tr('Ваш вариант','Your version')
const sample = () => tr('Пример эффектов','Sample effects')
const hint = () => tr('Пример, не активные эффекты персонажа. Порядок и длительность условные. Удерживайте на изображении или нажмите пробел для сравнения.',
  'Sample, not the player’s active effects. Order and timing are illustrative. Hold on the image or press Space to compare.')

function controls(connected:boolean) {
  const before = connected ? tr('Сейчас в игре','In game now') : tr('Стандартно','Default')
  const restart = tr('В начало','Restart')
  return `<div class="th-head">
    <h2>${tr('Предпросмотр','Preview')}</h2>
    <span class="th-focus" aria-live="polite"></span>
    <div role="group" aria-label="${scaleLabel()}">
      <button type="button" data-zoom="1" aria-pressed="true">1×</button>
      <button type="button" data-zoom="2" aria-pressed="false">2×</button>
    </div>
  </div>
  <div class="th-viewport">
    <canvas tabindex="0" role="img" width="428" height="148" title="${hint()}" aria-label="${sample()}"></canvas>
  </div>
  <div class="th-footer">
    <button class="bare" type="button" data-hud="play"></button>
    <button class="bare" type="button" data-hud="reset" title="${restart}" aria-label="${restart}">${icon('reset')}</button>
    <span class="th-example" title="${hint()}">${sample()}</span>
    <div role="group" aria-label="${tr('Сравнение','Comparison')}">
      <button type="button" data-hud="before" aria-pressed="false">${before}</button>
      <button type="button" data-hud="result" aria-pressed="true">${sideLabel()}</button>
    </div>
  </div>`
}

export function bindTriggerHud(host:HTMLElement,client:Client,data:IconCatalogue,item:Outfit,engine:Engine,
  connected = !!client.root && !client.needsReconnect) {
  const baseline = connected ? 'live' : 'stock'
  host.innerHTML = controls(baseline==='live')
  const control = (key:string) => $<HTMLButtonElement>('[data-hud='+key+']',host)
  const play = control('play'), before = control('before'), result = control('result')
  const caption = $('.th-focus',host)
  const view = $('.th-viewport',host), canvas = $('canvas',host) as HTMLCanvasElement
  const ctx = canvas.getContext('2d',{alpha:false})!
  const zooms = host.querySelectorAll<HTMLButtonElement>('[data-zoom]')
  const extras = new Map<string,HTMLCanvasElement>()
  const texture = (side:Side) => previewTextures(engine,item,side,undefined,extras)
  const sources = {stock:texture('stock'),live:texture('live'),result:texture('result')}
  let art = effectSheets(data,item)
  let slots: {x:number;y:number;label:string}[] = []
  let focus = item.triggers.at(-1)?.id, level:number|undefined
  let frame=0, zoom=1, raf=0, live=false, held=false, disposed=false
  let running:number|undefined, city: HTMLImageElement|undefined
  const events = new AbortController()
  const listen = {signal:events.signal}
  const pressed = (b:HTMLButtonElement,v:boolean) => b.setAttribute('aria-pressed',String(v))

  let revision = 0
  function draw() {
    raf = 0
    if (disposed || !view.clientWidth) return
    const side = live || held ? baseline : 'result'
    pressed(before,side!=='result')
    pressed(result,side==='result')
    const width = Math.max(effectOrigin+5*26,Math.floor(view.getBoundingClientRect().width))
    const columns = Math.max(5,Math.min(12,Math.floor((width-effectOrigin-6)/26)))
    const model = art.render(focus,level,frame,columns)
    const job = ++revision
    if (model.ready) {
      canvas.dataset.ready = 'false'
      caption.textContent = tr('Загрузка иконок…','Loading icons…')
      void model.ready.then(()=>{
        if (job===revision) queue()
      }).catch(e=>{
        if (job!==revision || disposed) return
        caption.textContent = tr('Иконки не загружены','Icons unavailable')
        notice(problem(e),true)
      })
      return
    }
    if (canvas.width!==width) canvas.width=width
    canvas.style.width = width*zoom+'px'
    const {height} = canvas
    ctx.imageSmoothingEnabled = true
    if (city) {
      const factor = Math.max(width/city.width,height/768)
      ctx.drawImage(city,(city.width-width/factor)/2,(768-height/factor)/2,width/factor,height/factor,0,0,width,height)
    } else {
      ctx.fillStyle = '#363747'
      ctx.fillRect(0,0,width,height)
    }
    const x = Math.floor((width - effectOrigin - 26*columns)/2), y = 9
    const {rows,strips} = model.paint(side)
    const painter = new ScenePainter(ctx,sources[side],{
      effects:strips, x:-1,y:-1,pressed:false,vertical:false,rows:5,rotation:0,zoom:1,
      hidden:new Set(),offsets:new Map(),front:'',
    })
    personalHud(painter,x,y,false)
    painter.draw(true)
    slots=[]
    caption.textContent=''
    const labels:string[] = []
    let activeX = x+effectOrigin, activeY = y+104
    for (const [r,row] of rows.entries()) {
      for (const [i,skill] of row.entries()) {
        const label = title(skill.card) + ' #' + skill.id
        const px = x+effectOrigin+i*26, py = y+r*26
        slots.push({x:px,y:py,label})
        labels.push(label)
        if (skill.id!==focus) continue
        activeX = px
        activeY = py
        const category = r===rows.length-1 ? tr('Триггеры','Triggers') : tr('Баффы','Buffs')
        caption.textContent = title(skill.card) + ' · ' + category
        caption.title = label + ' · ' + category
        ctx.strokeStyle = '#23152e'
        ctx.lineWidth = 3
        ctx.strokeRect(activeX-.5,activeY-.5,26,26)
        ctx.strokeStyle = '#f2dfff'
        ctx.lineWidth = 1
        ctx.strokeRect(activeX-.5,activeY-.5,26,26)
      }
    }
    const native = rows.at(-1)!
    canvas.setAttribute('aria-label',sample()+': '+labels.join(', ')+'. '+tr('Триггеры: ','Triggers: ')+native.map(s=>title(s.card)+' #'+s.id).join(', '))
    canvas.dataset.side = side
    canvas.dataset.triggers = native.map(s=>s.id).join(',')
    canvas.dataset.frame = String(frame)
    canvas.dataset.ready = String(!!city)
    if (zoom===2 || width>view.clientWidth) {
      const reveal = (pos:number,screen:number,offset:number) => pos<offset+5 || pos+25*zoom>offset+screen-5
        ? Math.max(0,pos+13*zoom-screen/2) : offset
      view.scrollLeft = reveal(activeX*zoom,view.clientWidth,view.scrollLeft)
      view.scrollTop = reveal(activeY*zoom,view.clientHeight,view.scrollTop)
    }
  }
  function queue() { if (!disposed && !raf) raf = requestAnimationFrame(draw) }
  function playback(on:boolean) {
    window.clearInterval(running)
    running = on ? window.setInterval(()=>{
      if (document.hidden || held) return
      frame=(frame+1)%demoFrames
      queue()
    },1400) : undefined
    play.title = on ? tr('Пауза','Pause') : tr('Демонстрация эффектов','Play sample effects')
    play.setAttribute('aria-label',play.title)
    pressed(play,on)
    play.innerHTML = icon(on?'pause':'play')
  }
  play.onclick = () => playback(running===undefined)
  playback(false)
  control('reset').onclick = () => { playback(false); frame=0; queue() }
  before.onclick = () => { live=true; queue() }
  result.onclick = () => { live=false; queue() }
  for (const button of zooms) button.onclick = () => {
    zoom = Number(button.dataset.zoom)
    for (const b of zooms) pressed(b,b===button)
    cancelAnimationFrame(raf)
    draw()
  }
  const release = () => { if (held) { held=false; queue() } }
  canvas.onpointermove = e => {
    const rect = canvas.getBoundingClientRect()
    const x = (e.clientX-rect.left)*canvas.width/rect.width
    const y = (e.clientY-rect.top)*canvas.height/rect.height
    const effect = slots.find(s=>x>=s.x && x<s.x+25 && y>=s.y && y<s.y+25)
    canvas.title = effect ? effect.label : hint()
  }
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button!==0) return
    canvas.setPointerCapture(e.pointerId)
    held=true
    queue()
  }
  canvas.onlostpointercapture = release
  canvas.onkeydown = e => {
    if (e.code!=='Space') return
    e.preventDefault()
    held=true
    queue()
  }
  canvas.onkeyup = e => { if (e.code==='Space') release() }
  canvas.onblur = release
  window.addEventListener('blur',release,listen)
  const size = new ResizeObserver(queue)
  size.observe(view)
  void skyCity().then(image=>{ city=image; queue() }).catch(e=>{ if (!disposed) notice(problem(e),true) })
  queue()
  return {
    sync(next:Outfit,id?:number,rank?:number) {
      if (disposed) return
      if (item.skillIcons !== next.skillIcons || item.skillIconsEnabled !== next.skillIconsEnabled || item.triggers !== next.triggers)
        art = effectSheets(data,next)
      if (item.bars!==next.bars || item.barsEnabled!==next.barsEnabled ||
          item.theme!==next.theme || item.themeEnabled!==next.themeEnabled)
        sources.result = previewTextures(engine,next,'result',undefined,extras)
      const last = next.triggers.at(-1)?.id
      if (id!==undefined || item.triggers.at(-1)?.id!==last) {
        focus=id ?? last
        level=rank
      }
      item=next
      live=false
      queue()
    },
    dispose() {
      disposed=true
      size.disconnect()
      window.clearInterval(running)
      events.abort()
      cancelAnimationFrame(raf)
    },
  }
}
