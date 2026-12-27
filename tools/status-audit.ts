import { skillDirectory } from '../src/skills/directory.ts'
import type { ClientSkill, SkillDatabase } from '../src/skills/index.ts'
import { reviewedStatusIds } from '../src/skills/status-review.ts'
import { triggerEntries, type TriggerEntry } from '../src/triggers/catalogue.ts'

// These are exclusion notes for the reference client, not exceptions to the
// planner. Require a fresh review when a boundary ID enters/leaves this set.
const exclusions:readonly [readonly number[],string][] = [
  [[454,458,459,93772,93796,93797,93903], 'Установка зоны, а не статус персонажа.'],
  [[93904], 'Связь с зоной 93903 не подтверждает выдачу статуса профессии.'],
  [[985,92708], 'Действие с враждебной составляющей и флагом дебаффа.'],
  [[1540,92986,93891], 'Защита самого персонажа, но в клиенте стоит флаг дебаффа.'],
  [[92497], 'Олимпиадное действие без подтверждённой строки постоянного эффекта.'],
  [[92707], 'Цепное восстановление: действие, а не статус.'],
  [[93121,93124,93151,93159,93164,93260,93778,93812], 'Перемещение или смена позиции; нет отдельного подтверждённого баффа под этим ID.'],
  [[93899], 'Призыв. Эффект Boar Blessing 93900 уже имеет тип 4.'],
  [[538,778,810,811,812,813,840,841,842,929,930,931,1520,1521,1522,93085], 'Смена формы или стойки.'],
  [[1217,1219,93583], 'Лечение с периодической частью, не доказано совпадение ID полезного статуса.'],
  [[1229,93892], 'Периодическое лечение. Нет подтверждения переноса как обычного усиления.'],
  [[1410,1487], 'Восстановление с отдельной настройкой отображения Scryde.'],
  [[1420,1421,1423], 'Поддерживаемая атака по области.'],
  [[1430,1480], 'Восстановление MP с ограничениями для применившего.'],
  [[5450,5452], 'Нет подтверждения изучения игроком или выдачи его талантом.'],
  [[5454,5455], 'Враждебная привязка без обычного флага дебаффа.'],
  [[92786,92787,92788], 'Накопление зарядов для другого умения.'],
]

function boundary(e:TriggerEntry) {
  const first = e.levels[0]!
  return e.category === 'blocked' && (e.roles.includes('BUFF') ||
    first.operateType===1 && !first.isDebuff && first.isMagic!==4)
}

export function auditStatuses(db:SkillDatabase, rows:readonly ClientSkill[]) {
  const directory = skillDirectory(db,rows)
  const entries = triggerEntries(directory)
  const notes = new Map<number,string>()
  const issues:string[] = []
  for (const [ids,reason] of exclusions) for (const id of ids) {
    if (notes.has(id)) throw new Error('Duplicate status note: '+id)
    notes.set(id,reason)
  }
  const expected = new Set(reviewedStatusIds)
  const records = entries.map(e=>{
    const {id,category,review} = e
    if (review) expected.delete(id)
    if (review?.decision==='mismatch') issues.push('Changed status signature: '+id)
    if (category==='mixed' && !review) issues.push('Unreviewed mixed skill: '+id)
    const note = notes.get(id)
    if (boundary(e) && !review && !note) issues.push('Unreviewed exclusion: '+id)
    if (boundary(e)) notes.delete(id)
    const first = e.levels[0]!
    return {
      id,name:e.nameEn,category,roles:e.roles,reasons:e.reasons,review,exclusion:note,
      classes:e.classes,learned:e.learningClasses,season:e.seasonalClasses,talents:e.talentCards,
      sourceClasses:e.sourceClasses,links:directory.lib.effects.from(id),
      ordinary:e.levels.filter(r=>!r.enchanted).length,total:e.levels.length,
      operateType:first.operateType,isMagic:first.isMagic,isDebuff:first.isDebuff,
    }
  })
  for (const id of [...notes.keys(),...expected]) issues.push('Missing or reclassified ID: '+id)
  for (const link of directory.lib.effects.conflicts) issues.push('Effect '+link.from+' → '+link.to+': '+link.reason)
  const branches = db.graph.all.filter(p=>p.tier===3).map(p=>({
    key:p.key,name:p.name,
    buffs:records.filter(r=>r.category==='buff' && r.classes.includes(p.key)).map(r=>r.id),
    native:records.filter(r=>r.category==='native' && (r.classes.includes(p.key) || r.sourceClasses.includes(p.key))).map(r=>r.id),
  }))
  return {issues,branches,records}
}
