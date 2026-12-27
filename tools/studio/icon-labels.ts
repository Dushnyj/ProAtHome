import { professionGraph } from '../../src/skills/professions.ts'
import type { SkillRole } from '../../src/skills/roles.ts'
import { gameLanguage, tr } from './i18n.ts'
import type { CastKind, IconCard } from './icon-catalogue.ts'

export const graph = professionGraph('scryde-x-2027')
export const jobs = graph.all.filter(p => p.tier === 3)
// Legacy Russian names are search aliases only. Class names, including the
// impact list in the editor, do not depend on either language setting.
export const jobAliases: Record<string,string> = {
  '88':'Дуэлист','89':'Полководец','90':'Рыцарь Феникса','91':'Рыцарь Ада','92':'Снайпер',
  '93':'Авантюрист','94':'Архимаг','95':'Пожиратель Душ','96':'Чернокнижник','97':'Кардинал','98':'Апостол',
  '99':'Храмовник Евы','100':'Виртуоз','101':'Странник Ветра','102':'Страж Лунного Света',
  '103':'Мастер Стихий','104':'Мастер Призывов','105':'Жрец Евы','106':'Храмовник Шилен',
  '107':'Призрачный Танцор','108':'Призрачный Охотник','109':'Страж Теней','110':'Повелитель Бури',
  '111':'Владыка Теней','112':'Жрец Шилен','113':'Титан','114':'Аватар','115':'Деспот',
  '116':'Глас Судьбы','117':'Кладоискатель','118':'Мастер','131':'Каратель','132':'Инквизитор (М)',
  '133':'Инквизитор (Ж)','134':'Диверсант','136':'Арбитр',
}
export const jobName = (k:string) => graph.get(k)?.name ?? k
export const races = () => ({
  human:tr('Человек','Human'),elf:tr('Светлый эльф','Light Elf'),'dark-elf':tr('Тёмный эльф','Dark Elf'),
  orc:tr('Орк','Orc'),dwarf:tr('Гном','Dwarf'),kamael:tr('Камаэль','Kamael'),
})
export const title = (c:IconCard) => ((gameLanguage() === 'ru' ? c.nameRu : c.nameEn) || c.nameEn || c.nameRu)
  .replace(/[\ue000-\uf8ff]/g,'').trim()
export const categoryNames = ():Record<SkillRole,string> & Record<string,string> => ({
  ATTACK:tr('Атакующие','Offensive'),BUFF:tr('Баффы','Buffs'),DEBUFF:tr('Дебаффы','Debuffs'),
  HEAL:tr('Лечение HP','HP healing'),MP:tr('Восстановление MP','MP recovery'),CP:tr('Восстановление CP','CP recovery'),
  CLEANSE:tr('Очищение','Cleanses'),REVIVE:tr('Воскрешение','Resurrection'),
  SUMMON:tr('Призыв','Summoning'),MOVE:tr('Перемещение','Movement'),TRANSFORM:tr('Трансформации','Transformations'),
  TOGGLE:tr('Переключаемые','Toggles'),PASSIVE:tr('Пассивные','Passive'),UTILITY:tr('Вспомогательные','Utility'),
  GRANT:tr('Из талантов','Talent grants'),EFFECT:tr('Эффекты','Effects'),
  attack:tr('Атака','Attack'),defence:tr('Защита','Defence'),master:tr('Мастерство','Mastery'),
})
export const normalized = (s:string) => s.trim().toLowerCase().replaceAll('ё','е')
export const castNames = ():Record<CastKind,string> => ({
  magic:tr('Магические','Magical'), physical:tr('Физические','Physical'),
  music:tr('Песни и танцы','Songs and dances'), other:tr('Другие типы','Other types'),
})
