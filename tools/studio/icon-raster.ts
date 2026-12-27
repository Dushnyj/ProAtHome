import { resize } from 'utx-engine/transfer'
import type { IconDesign } from '../../src/skill-icons/design.ts'
import { pixels, toImage } from './icon-source.ts'

export const plainDesign = (base:string):IconDesign => ({
  base, frame:'none', frameColor:'#FFCF74', frameWidth:1,
  text:'', textColor:'#FFFFFF', textSize:10, position:'br', outline:true, plate:0, plateColor:'#14131E',
  background:'#1C1D31', opacity:0, scale:100, tintColor:'#BBA2FF', tint:0,
})

function rgb(value:string) {
  const n = parseInt(value.slice(1),16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}

// Map luminance through the selected midtone, keeping existing highlights and shadows.
function tone(bytes:Uint8Array, color:string, strength:number) {
  const channels = rgb(color)
  const t = strength / 100
  for (let i=0;i<bytes.length;i+=4) {
    if (!bytes[i+3]) continue
    const l = (.2126*bytes[i]! + .7152*bytes[i+1]! + .0722*bytes[i+2]!) / 255
    for (let j=0;j<3;j++) {
      const mid = channels[j]!
      const v = l <= .5 ? 2*l*mid : mid + (2*l-1)*(255-mid)
      bytes[i+j] = Math.round(bytes[i+j]!*(1-t) + v*t)
    }
  }
}

type Context = OffscreenCanvasRenderingContext2D
function frame(ctx:Context,d:IconDesign) {
  const size = ctx.canvas.width, unit = size/32, width = d.frameWidth*unit
  const edge = (inset:number,w:number) => {
    const length = size-2*inset
    ctx.fillRect(inset,inset,length,w)
    ctx.fillRect(inset,inset+length-w,length,w)
    ctx.fillRect(inset,inset+w,w,length-2*w)
    ctx.fillRect(inset+length-w,inset+w,w,length-2*w)
  }
  ctx.fillStyle = d.frameColor
  if (d.frame === 'none') return 0
  if (d.frame === 'corners') {
    const length = 8*unit
    for (const x of [0,size-length]) for (const y of [0,size-length]) {
      ctx.fillRect(x,y ? size-width : 0,length,width)
      ctx.fillRect(x ? size-width : 0,y,width,length)
    }
  } else if (d.frame === 'bevel') {
    const channels = rgb(d.frameColor)
    const metal = ctx.createLinearGradient(0,0,size*.38,size)
    for (const [at,light] of [[0,.78],[.19,0],[.44,-.52],[.63,.32],[.78,0],[1,-.60]] as const) {
      const color = channels.map(v => Math.round(v + Math.abs(light)*((light>0 ? 255 : 0)-v)))
      metal.addColorStop(at,'rgb('+color.join(',')+')')
    }
    ctx.fillStyle = metal
    edge(0,width)
    ctx.fillStyle = '#100917ac'
    edge(width,unit)
    return width+unit
  } else {
    edge(0,width)
    if (d.frame === 'double') {
      ctx.fillStyle = d.frameColor+'cc'
      edge(width+unit,unit)
      return width+2*unit
    }
  }
  return width
}

function caption(ctx:Context,d:IconDesign,inset:number) {
  const text = d.text.trim()
  const side = ctx.canvas.width, u = side/32
  const pad = (d.plate ? 2 : 1)*u
  const area = side-2*(inset+pad)
  // Fit the painted bounds (including italic overhangs/descenders), not the pen advance.
  const metrics = (sz:number) => {
    ctx.font = `bold ${sz}px Arial, sans-serif`
    const m = ctx.measureText(text)
    return {w:m.actualBoundingBoxLeft+m.actualBoundingBoxRight,
      h:m.actualBoundingBoxAscent+m.actualBoundingBoxDescent,
      left:m.actualBoundingBoxLeft, top:m.actualBoundingBoxAscent}
  }
  let font = d.textSize*u
  let box = metrics(font)
  while (font > 7*u && (box.w>area || box.h>area)) box = metrics(--font)
  if (box.w>area || box.h>area || !box.w || !box.h) return false
  const anchor = (k:string,length:number) => {
    if (k === 't' || k === 'l') return inset+pad
    if (k === 'b' || k === 'r') return side-inset-pad-length
    return Math.round((side-length)/2)
  }
  const x = anchor(d.position[1]!,box.w), y = anchor(d.position[0]!,box.h)
  if (d.plate) {
    ctx.fillStyle = d.plateColor
    ctx.globalAlpha = d.plate/100
    ctx.fillRect(x-pad,y-pad,box.w+2*pad,box.h+2*pad)
    ctx.globalAlpha = 1
  }
  if (d.outline) {
    ctx.strokeStyle = '#070810'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 2*u
    ctx.strokeText(text,x+box.left,y+box.top)
  }
  ctx.fillStyle = d.textColor
  ctx.fillText(text,x+box.left,y+box.top)
  return true
}

/** Prepare the artwork once for all frame variants. Text never touches this surface. */
export function prepareArtwork(d:IconDesign) {
  const original = toImage(d.base)
  const source = pixels(original)
  const size = source.width
  const inset = Math.round(size*(100-d.scale)/200)
  const length = size-2*inset
  const ctx = new OffscreenCanvas(size,size).getContext('2d',{willReadFrequently:true})!
  let artwork = original
  if (d.opacity < 100) {
    const image = inset ? resize(source,length,length,'stretch',true) : source
    if (!('rgba' in image)) throw new Error('Expected RGBA icon')
    artwork = image.rgba.slice()
    if (d.tint) tone(artwork,d.tintColor,d.tint)
    ctx.putImageData(new ImageData(new Uint8ClampedArray(artwork),length,length),inset,inset)
  }
  // The full-size colour covers the artwork, but never the frame or text.
  if (d.opacity) {
    ctx.globalAlpha = d.opacity/100
    ctx.fillStyle = d.background
    ctx.fillRect(0,0,size,size)
    ctx.globalAlpha = 1
  }
  const layer = ctx.getImageData(0,0,size,size)
  return {
    original,
    render(style:IconDesign) {
      if (!inset && !d.opacity && style.frame === 'none' && !style.text.trim()) return {rgba:artwork,fits:true}
      ctx.putImageData(layer,0,0)
      const margin = frame(ctx,style)
      const fits = !style.text.trim() || caption(ctx,style,margin)
      return {rgba:new Uint8Array(ctx.getImageData(0,0,size,size).data.buffer),fits}
    },
  }
}
