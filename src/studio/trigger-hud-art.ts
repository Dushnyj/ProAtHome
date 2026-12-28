import { resize } from 'utx-engine/transfer'
import type { Snapshot } from '../sets/index.ts'
import type { IconCatalogue } from './icon-catalogue.ts'
import { replacements } from './icon-choices.ts'
import { hydrateArt } from './skill-art.ts'
import { pixels, toImage } from './icon-source.ts'
import { demoFrames, hudEffects, type HudSkill } from './trigger-hud-model.ts'
import type { Side } from './theme-textures.ts'

/** Reuse the native effect rail and sampling boundaries in both editors.
 * Resize once from the primary skill texture; the shortcut slot and talent
 * card are independent edits and must not affect a personal status icon. */
export function effectSheets(data:IconCatalogue, item:Snapshot) {
  const changes = item.skillIconsEnabled ? replacements(item.skillIcons) : undefined
  const sprites = new Map<string|number,ImageData>()
  const context = data.cards.filter(c => c.card===null && (c.id===1160 || c.id>=264 && c.id<=273))
  const index = new Map(data.triggers.map(c=>[c.id,c]))
  function sprite({card,rank}:HudSkill,side:Side) {
    const edit = side==='result' && changes?.get(card,rank,'icon')
    const key = edit ? edit.image : (side==='live' ? rank.installedIcon ?? rank.icon : rank.icon)
    const existing = sprites.get(key)
    if (existing) return existing
    const bytes = typeof key==='string' ? toImage(key) : data.art[key]
    if (!bytes?.length) return
    const icon = resize(pixels(bytes),25,25,'stretch',true)
    if (!('rgba' in icon)) return
    const image = new ImageData(new Uint8ClampedArray(icon.rgba),25,25)
    sprites.set(key,image)
    return image
  }
  function sheets(rows:HudSkill[][],side:Side) {
    return rows.map(row=>{
      const strip = document.createElement('canvas')
      strip.width = row.length * 25
      strip.height = 25
      const ctx = strip.getContext('2d')!
      for (const [i,skill] of row.entries()) {
        const image = sprite(skill,side)
        if (image) ctx.putImageData(image,i*25,0)
        else {
          // A missing UTX entry must stay in its own slot. Collapsing it
          // would misrepresent the focus and the position of its neighbours.
          ctx.fillStyle = '#171a22'
          ctx.fillRect(i*25,0,25,25)
          ctx.strokeStyle = '#74778a'
          ctx.strokeRect(i*25+.5,.5,24,24)
          ctx.fillStyle = '#e5e6f4'
          ctx.font = 'bold 14px Tahoma,Arial,sans-serif'
          ctx.fillText('?',i*25+9,17)
        }
      }
      return strip
    })
  }
  function render(focus?:number,level?:number,frame=0,columns=12) {
    const sample = hudEffects(data.triggers,item.triggers,{focus,level,frame:frame%demoFrames,columns,context,
      edited:(card,rank)=>!!changes?.get(card,rank,'icon')})
    const ready = hydrateArt(data,sample.stock.flatMap(row=>row.flatMap(({rank})=>[rank.icon,rank.installedIcon ?? rank.icon])))
    const paint = (side:Side) => ({ rows:sample[side], strips:sheets(sample[side],side) })
    return {ready,paint}
  }
  return { render,index }
}
