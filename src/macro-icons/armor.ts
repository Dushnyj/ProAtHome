// One ordinary upper body (or full-body item) per family and armour type.
// The IDs are from the Scryde item tables, not indices into the texture list.
export const armorTypes = ['heavy','light','robe'] as const
export type ArmorType = typeof armorTypes[number]
// These are the seven ItemGrade badges in the stock L2UI_CT1 package.
export const badgeGrades = ['S84','S80','S','A','B','C','D'] as const
export type BadgeGrade = typeof badgeGrades[number]
export type ArmorGrade = BadgeGrade | 'NG' | 'special'
export interface Chest {
  id: number
  pack: 'Icon.utx' | 'ScrydeIcon.utx'
  path: string
}
export interface ArmorFamily {
  name: string
  grade: ArmorGrade
  aliases: string
  pieces: Partial<Record<ArmorType, Chest>>
}

function upper(id:number, model:number, variant = '00'):Chest {
  const code = String(model).padStart(2,'0')
  return {id,pack:'Icon.utx',path:`upbody_i.armor_t${code}_u_i${variant}`}
}
function suit(id:number, model:number):Chest {
  return {id,pack:'Icon.utx',path:`onepiece.armor_t${model}_ul_i00`}
}
function honour(id:number, model:number):Chest {
  return {id,pack:'ScrydeIcon.utx',path:`Armor.armor_t${model}_u_i00`}
}
function family(grade:ArmorGrade, name:string, aliases:string, pieces:ArmorFamily['pieces']):ArmorFamily {
  return {grade,name,aliases,pieces}
}

// Scryde lists Dynasty as S (Expertise 239, level 6), unlike some HF
// references. Keep the 114-slot collection order independent of the filter.
export const armorFamilies:readonly ArmorFamily[] = [
  family('S84','Vesper','веспер венера noble nobless',{heavy:upper(13432,94), light:upper(13433,95), robe:upper(13434,96)}),
  family('S84','Vorpal','ворпал верпес',{heavy:upper(15592,94,'03'), light:upper(15593,95,'03'), robe:upper(15594,96,'03')}),
  family('S84','Elegia','элегия эля',{heavy:upper(15575,97), light:upper(15576,98), robe:upper(15577,99)}),
  family('S80','Moirai','морай мойра дестино destino',{heavy:upper(15609,100), light:upper(15610,101), robe:upper(15611,102)}),
  family('S','Dynasty','династия дино',{heavy:upper(9416,91), light:upper(9425,92), robe:upper(9432,93)}),
  family('S','Imperial Crusader','имперский крестоносец ик ic',{heavy:upper(6373,88)}),
  family('S','Draconic','драконий драконик драк',{light:suit(6379,89)}),
  family('S','Major Arcana','мажор аркана тайная магия ma',{robe:suit(6383,90)}),
  family('special','Honour','honor честь чести',{heavy:honour(17352,901), light:honour(17315,902), robe:honour(17320,903)}),
  family('A','Majestic','маджестик мажестик величие мж',{heavy:suit(2383,83), light:suit(2395,84), robe:suit(2409,85)}),
  family('A','Nightmare','найтмар кошмар нм nm',{heavy:suit(374,80), light:suit(2394,81), robe:suit(2408,82)}),
  family('A','Tallum','таллум талум тм tm',{heavy:suit(2382,77), light:suit(2393,78), robe:upper(2400,79)}),
  family('A','Dark Crystal','темный кристалл дарк кристал дк dc',{heavy:upper(365,74), light:upper(2385,75), robe:suit(2407,76)}),
  family('A','Apella','апелла клан clan',{heavy:suit(7861,1004), light:suit(7864,1005), robe:suit(7867,1006)}),
  family('B','Doom','дум рока',{heavy:suit(2381,71), light:suit(2392,72), robe:upper(2399,73)}),
  family('B','Blue Wolf','синий волк синего волка бв bw',{heavy:upper(358,68), light:suit(2391,69), robe:upper(2398,70)}),
  family('B','Avadon','авадон ава',{heavy:upper(2376,66), light:suit(2390,67), robe:suit(2406,59)}),
  family('B','Zubei','зубей зубея',{heavy:upper(357,64), light:upper(2384,65), robe:upper(2397,56)}),
  family('C','Full Plate','фулл плейт полный латный фп fp',{heavy:suit(356,62)}),
  family('C','Composite','композит композитный',{heavy:suit(60,61)}),
  family('C','Chain Mail','кольчуга кольчужный чейн',{heavy:upper(354,48)}),
  family('C','Drake','дрейк дракон',{light:suit(401,21)}),
  family('C','Theca','тека кожаный',{light:upper(400,63)}),
  family('C','Plated Leather','латный кожаный плейт пл pl',{light:upper(398,47)}),
  family('C','Mithril Shirt','укрепленная мифриловая рубаха reinforced',{light:upper(397,47)}),
  family('C','Divine','божественный дивайн',{robe:upper(442,57)}),
  family('C','Demon','демона демон',{robe:upper(441,54)}),
  family('C','Karmian','кармиан магии',{robe:upper(439,53)}),
  family('D','Pride','клятва клана клятвы прайд clan oath',{heavy:suit(7851,1001), light:suit(7854,1002), robe:suit(7857,1003)}),
  family('D','Brigandine','брига бригантина панцирный',{heavy:upper(352,43)}),
  family('D','Mithril','мифрил митрил',{heavy:upper(58,19), robe:upper(437,51)}),
  family('D','Manticore','мантикора мантикоры',{light:upper(395,42)}),
  family('D','Reinforced Leather','усиленный кожаный укрепленный',{light:upper(394,13)}),
  family('D','Knowledge','знаний знания',{robe:upper(436,41)}),
  family('NG','Wooden','деревянный дерево',{heavy:upper(23,6)}),
  family('NG','Devotion','преданность преданности девоушен',{robe:upper(1101,55)}),
]

export const armorPieces = armorFamilies.flatMap(family => armorTypes.flatMap(type => {
  const piece = family.pieces[type]
  return piece ? [{family,type,...piece}] : []
}))
