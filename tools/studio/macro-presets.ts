import { armorIcons, macroStock, professionIcons } from '../../src/macro-icons/render.ts'
import { armorPieces, badgeGrades, type ArmorType } from '../../src/macro-icons/armor.ts'
import { jobs } from './icon-labels.ts'
import { tr } from './i18n.ts'

export type Pack = 'armor'|'classes'|'numbers'|'keys'|'stock'|'complete'
export interface Preset {
  label:string
  rgba:Uint8Array
  armor?:typeof armorPieces[number]
}
export function packs(): Record<Pack,string> {
  return {
    armor:tr('Доспехи','Armour'), classes:tr('Профессии','Classes'),
    numbers:tr('Цифры · 1–12','Numbers · 1–12'), keys:tr('Клавиши · F1–F12','Keys · F1–F12'),
    complete:tr('Подборка · 114','Collection · 114'), stock:tr('Стандартно','Default'),
  }
}
function armorLabel(type:ArmorType) {
  return type === 'heavy' ? tr('Тяжёлые','Heavy') : type === 'light' ? tr('Лёгкие','Light') : tr('Роба','Robe')
}
function armorPack() {
  return armorPieces.map(armor => ({
    label:armor.family.name + ' · ' + armorLabel(armor.type), rgba:armorIcons.get(armor.path)!, armor,
  }))
}
export function matchingArmor(list:Preset[], grade:string, search:string) {
  const clean = (s:string) => s.toLowerCase().replaceAll('ё','е')
  const query = clean(search).trim()
  const requestedGrade = badgeGrades.find(g => g.toLowerCase() === query)
  return list.filter(({armor}) => {
    if (!armor || (grade && armor.family.grade !== grade)) return false
    if (requestedGrade) return armor.family.grade === requestedGrade
    const {name,aliases} = armor.family
    return !query || clean(name + ' ' + aliases).includes(query) || String(armor.id) === query
  })
}

type Paint = OffscreenCanvasRenderingContext2D
function raster(draw:(ctx:Paint)=>void) {
  const c = new OffscreenCanvas(32,32).getContext('2d',{willReadFrequently:true})!
  draw(c)
  return new Uint8Array(c.getImageData(0,0,32,32).data.buffer)
}

// Integer-pixel metal trim. Leaving the four corner blocks dark keeps the
// glyph readable after the two-colour endpoints of each BC1 block are fitted.
function edge(c:Paint,bright:string,shade:string) {
  c.fillStyle = '#100f18'
  c.fillRect(0,0,32,1); c.fillRect(0,31,32,1)
  c.fillRect(0,1,1,30); c.fillRect(31,1,1,30)
  for (let i=0;i<4;i++) {
    c.fillStyle = shade
    c.fillRect(1,1,8,1); c.fillRect(1,1,1,8)
    c.fillStyle = bright
    c.fillRect(1,1,5,1); c.fillRect(1,2,1,4); c.fillRect(3,3,1,1)
    c.translate(32,0); c.rotate(Math.PI/2)
  }
}

function enamel(label:string,color:string) {
  return raster(c => {
    const glow = c.createRadialGradient(14,8,0,16,15,23)
    glow.addColorStop(0,color); glow.addColorStop(.8,'#0e1221'); glow.addColorStop(1,'#04050d')
    c.fillStyle = glow; c.fillRect(0,0,32,32)
    c.fillStyle = '#07091655'; c.fillRect(0,0,32,32)
    c.fillStyle = '#ccd9ff38'; c.fillRect(6,1,20,1)
    edge(c,'#f8e6bf','#88745b')
    // Measure the actual outlines so F11 and 1 are centred by ink, not advance.
    let size = label.startsWith('F') ? 19 : 23
    c.font = 'bold ' + size + 'px Arial'
    while (c.measureText(label).width > 27) c.font = 'bold ' + --size + 'px Arial'
    const m = c.measureText(label)
    const x = Math.round((32 + m.actualBoundingBoxLeft - m.actualBoundingBoxRight)/2)
    const y = Math.round((32 + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent)/2)
    c.strokeStyle = '#05040e'; c.lineWidth = 2.5; c.lineJoin = 'round'
    c.strokeText(label,x,y)
    const metal = c.createLinearGradient(0,10,0,25)
    metal.addColorStop(0,'#fffce9'); metal.addColorStop(.6,'#ffffff'); metal.addColorStop(1,'#d7c6a4')
    c.fillStyle = metal; c.fillText(label,x,y)
  })
}

export async function presetIcons(pack:Pack,palette:Record<'numbers'|'keys',string>):Promise<Preset[]> {
  if (pack === 'complete') {
    // Keep entire families together: B and above, Honour, Pride and Full Plate.
    // The full armour catalogue remains independently available.
    const armor = armorPack().filter(({armor:{family}}) =>
      ['S84','S80','S','A','B','special'].includes(family.grade) || ['Pride','Full Plate'].includes(family.name))
    const series:Pack[] = ['classes','numbers','keys']
    return [...armor,...(await Promise.all(series.map(id => presetIcons(id,palette)))).flat()]
  }
  if (pack === 'classes') return jobs.map(job => ({label:job.name,rgba:professionIcons.get(job.key)!}))
  if (pack === 'stock') return macroStock.map((rgba,i) => ({label:'#'+(i+1),rgba}))
  if (pack === 'armor') return armorPack()
  return Array.from({length:12},(_,i) => {
    const label = (pack === 'keys' ? 'F' : '') + (i+1)
    return {label,rgba:enamel(label,palette[pack])}
  })
}
