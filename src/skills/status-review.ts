import type { ClientSkill } from './client.ts'
import type { EffectLink } from './effects.ts'
import type { SkillRole } from './roles.ts'

/** Classification of the persistent status, not a rewrite of gameplay roles.
 * A carrier may still have an instant heal, a cleanse or a hostile proc. Only
 * the original ID may be planned; a relation never grants write permission. */
export interface StatusReview {
  readonly id: number
  readonly name: string
  readonly decision: 'carrier' | 'preserve' | 'separate' | 'mismatch'
  readonly reason: string
  /** Source of the positive icon when it can be identified. */
  readonly carrierId: number | null
  /** Secondary status, which may instead be a debuff on an attacker. */
  readonly effectId: number | null
  readonly effectKind: 'buff' | 'debuff' | null
}

interface Evidence {
  id: number
  name: string
  decision: Exclude<StatusReview['decision'],'mismatch'>
  roles: readonly SkillRole[]
  reason: string
  magic: 0 | 1
  range: number
  iconType: number
  cast?: 0 | 1
  // First: ordinary levels. Next: number of enchantments on routes 1, 2, ...
  ranks: readonly [number, ...number[]]
  effect?: { id:number; kind:'buff'|'debuff'; via:'cast'|'proc' }
}

// Scryde X skillgrp.dat + skillname-ru.dat, at the snapshot in docs/skills.md.
// Check the family shape rather than an icon: a user may already have edited
// the texture in this set. A new combination of roles needs its own review.
const observations: readonly Evidence[] = [
  { id:40, name:'Mystic Hymn', roles:['BUFF','CLEANSE'], magic:1, range:-1, iconType:2, ranks:[1],
    decision:'carrier', reason:'Снятие ослаблений происходит сразу. Защита группы и снижение расхода MP продолжаются 30 секунд, на Олимпиаде — 15.' },
  { id:59, name:"Eva's Blessing", roles:['BUFF','HEAL'], magic:0, range:-1, iconType:2, ranks:[3],
    decision:'carrier', reason:'После мгновенного лечения группа на минуту получает прибавку к максимуму HP и сопротивлению ослаблениям.' },
  { id:73, name:"Eva's Embrace", roles:['BUFF','HEAL'], magic:0, range:-1, iconType:2, ranks:[1],
    decision:'carrier', reason:'Мгновенное лечение дополняется минутным усилением группы и восстановлением HP каждую секунду.' },
  { id:121, name:'Battle Roar', roles:['BUFF','HEAL'], magic:0, range:-1, iconType:2, ranks:[6,30,30],
    decision:'carrier', reason:'После лечения у самого персонажа на 10 минут увеличивается максимум HP.' },
  { id:321, name:'Blinding Blow', roles:['ATTACK','BUFF','DEBUFF'], magic:0, range:40, iconType:0, ranks:[10,30,30],
    decision:'preserve', reason:'Удар кинжалом разворачивает противника. Отдельная запись ускорения атакующего не установлена.' },
  { id:341, name:'Touch of Life', roles:['BUFF','HEAL'], magic:0, range:40, iconType:2, ranks:[1,15,15],
    decision:'carrier', reason:'После восстановления HP у получателя остаётся двухминутное благословение с регенерацией и сопротивлениями.' },
  { id:368, name:'Vengeance', roles:['BUFF','DEBUFF'], magic:0, range:-1, iconType:2, ranks:[1,15,15,15],
    decision:'preserve', reason:'Защита персонажа совмещена с провокацией ближайших врагов. Отдельная запись враждебного действия не подтверждена.' },
  { id:369, name:'Evade Shot', roles:['ATTACK','BUFF'], magic:0, range:900, iconType:0, ranks:[1,15,15,15,15,15],
    decision:'preserve', reason:'Выстрел наносит урон цели. Прибавка к уклонению стрелка не выделена в проверенный статус.' },
  { id:409, name:'Critical Blow', roles:['ATTACK','BUFF'], magic:0, range:40, iconType:0, ranks:[10,30,30,30,30],
    decision:'preserve', reason:'Это удар с временным бонусом к смертельным атакам. Одноимённое умение 93501 пассивно и не является этим бонусом.' },
  { id:438, name:'Soul of the Phoenix', roles:['BUFF','REVIVE'], magic:1, range:-1, iconType:2, ranks:[1],
    decision:'preserve', reason:'Условие воскрешения при смерти нельзя отделить от статуса по таблице клиента. Совпадение имени с 21090 не доказывает связь.' },
  { id:441, name:'Force Meditation', roles:['BUFF','HEAL','MP'], magic:0, range:-1, iconType:2, ranks:[1],
    decision:'carrier', reason:'На персонаже остаётся минутный эффект медитации с регенерацией HP и MP, прерываемый при получении удара.' },
  { id:1311, name:'Body of Avatar', roles:['BUFF','HEAL'], magic:1, range:-1, iconType:1, ranks:[6,30,30],
    decision:'carrier', reason:'Однократное лечение сопровождает увеличение максимума HP группы на 20 минут.' },
  { id:1349, name:'Final Servitor', roles:['BUFF','HEAL'], magic:1, range:400, iconType:2, ranks:[1,15,15],
    decision:'carrier', reason:'После лечения боевые характеристики повышаются у слуги. Это его положительный эффект, а не бафф хозяина.' },
  { id:1363, name:'Chant of Victory', roles:['BUFF','HEAL'], magic:1, range:-1, iconType:2, ranks:[1,15,15,15],
    decision:'carrier', reason:'После лечения на группе остаётся усиление на 5 минут. Одноимённый 60-минутный вариант 93818 не входит в эту запись.' },
  { id:1416, name:"Pa'agrio's Fist", roles:['BUFF','CP'], magic:1, range:-1, iconType:2, ranks:[1,15,15],
    decision:'carrier', reason:'Помимо восстановления CP у членов клана на 5 минут повышается их максимум.' },
  { id:1505, name:'Sublime Self-Sacrifice', roles:['BUFF','HEAL','MP','CP'], magic:1, range:-1, iconType:2, ranks:[1],
    decision:'preserve', reason:'Жертва и восстановление ресурсов сопровождаются неуязвимостью на 15 секунд. У одноимённого эффекта 92981 другая длительность.' },
  { id:1561, name:'Battle Cry', roles:['BUFF','HEAL'], magic:0, range:-1, iconType:2, ranks:[5],
    decision:'carrier', reason:'Мгновенное лечение и увеличение максимума HP на 10 минут. Умение питомца 6049 с тем же именем не затрагивается.' },
  { id:20006, name:'Soul Roar', roles:['BUFF','HEAL','CP'], magic:0, range:-1, iconType:2, ranks:[1],
    decision:'carrier', reason:'После мгновенного восстановления HP и CP их максимумы у персонажа увеличены на 10 минут.' },
  { id:92892, name:'Shadow Walk', roles:['BUFF','MOVE'], magic:0, range:-1, iconType:2, ranks:[1],
    decision:'preserve', reason:'Перемещение и невидимость объединены с альтернативным применением. Независимый статус невидимости не установлен.' },
  { id:93061, name:'Sublime Self-Sacrifice', roles:['BUFF','HEAL','MP','CP'], magic:1, range:-1, iconType:2, ranks:[2],
    decision:'preserve', reason:'Жертва даёт неуязвимость на 3 или 5 секунд. Ни 1505, ни 92981 не совпадают по длительности и уровням.' },
  { id:93518, name:'Final Gambit', roles:['BUFF','CLEANSE'], magic:0, range:-1, iconType:2, ranks:[1],
    decision:'separate', effect:{id:93545, kind:'buff', via:'cast'},
    reason:'Снятие ослаблений — действие. У статуса с 75% уклонения 93545 уже выставлен тип 4.' },
  { id:93863, name:'Leaf Armor', roles:['BUFF','DEBUFF'], magic:1, range:-1, iconType:2, ranks:[1],
    decision:'carrier', effect:{id:93864, kind:'debuff', via:'proc'},
    reason:'Броня усиливает сопротивление Земле. Замедление заклинаний и умений атакующего записано отдельно в 93864.' },
  { id:93865, name:"Nature's Harvest", roles:['BUFF'], magic:1, cast:0, range:400, iconType:1, ranks:[10],
    decision:'separate', effect:{id:93866, kind:'buff', via:'cast'},
    reason:'Сбор жатвы — действие над телом врага. Регенерация HP и MP записана в 93866, все десять уровней уже имеют тип 4.' },
]

interface Family {
  readonly id:number
  readonly levels:readonly ClientSkill[]
  readonly produces:readonly EffectLink[]
}

const byId = new Map<number, Evidence>()
for (const row of observations) {
  if (byId.has(row.id)) throw new Error('Duplicate status review: '+row.id)
  byId.set(row.id,row)
}
export const reviewedStatusIds:readonly number[] = Object.freeze([...byId.keys()])

function matches(entry:Evidence, family:Family, roles:ReadonlySet<SkillRole>) {
  if (entry.roles.length!==roles.size || !entry.roles.every(role=>roles.has(role))) return false
  if (family.levels.length!==entry.ranks.reduce((a,b)=>a+b,0)) return false
  // Each known route must be complete, including the ordinary rank it enchants.
  const seen = new Set<number>()
  for (const r of family.levels) {
    const route = Math.floor(r.level/100)
    if (r.id!==entry.id || !Number.isSafeInteger(r.level) || r.level<1 || seen.has(r.level) ||
        !entry.ranks[route] || r.level%100<1 || r.level%100>entry.ranks[route]! ||
        r.enchanted!==(route>0) || r.enchantSkillLevel!==(route ? entry.ranks[0] : 0) ||
        r.operateType!==(entry.cast ?? 1) || r.isMagic!==entry.magic || r.isDebuff!==false ||
        r.iconType!==entry.iconType || r.castRange!==entry.range ||
        !(r.nameRu || r.nameEn) || [r.nameRu,r.nameEn].some(v=>v && v!==entry.name)) return false
    seen.add(r.level)
  }
  const effect = entry.effect
  if (!effect) return !family.produces.length
  const link = family.produces[0]
  return family.produces.length===1 && !!link && link.from===entry.id && link.to===effect.id &&
    link.kind===effect.kind && link.via===effect.via
}

/** Never widen eligibility for an unreviewed combination or a changed client.
 * The ordinary catalogue must still run every independent safety check. */
export function reviewStatus(family:Family, roles:ReadonlySet<SkillRole>): StatusReview | undefined {
  const row = byId.get(family.id)
  if (!row) return
  const {id,name,decision,reason,effect} = row
  if (!matches(row,family,roles)) return {id,name,decision:'mismatch',carrierId:null,effectId:null,effectKind:null,
    reason:'Уровни, свойства или связь эффекта не совпадают с проверенной версией.'}
  return {id,name,decision,reason,carrierId:decision==='carrier' ? id : effect?.id ?? null,
    effectId:effect?.id ?? null,effectKind:effect?.kind ?? null}
}
