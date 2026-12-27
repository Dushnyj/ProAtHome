import type { GameLanguage } from '../../src/game-language.ts'

export type Locale = 'ru' | 'en'
type Preference = 'interface' | 'game'
function read(key: Preference): Locale {
  try { return localStorage.getItem('pro-at-home:' + key) === 'en' ? 'en' : 'ru' }
  catch { return 'ru' }
}

const selected = { interface: read('interface'), game: read('game') }
export const locale = (): Locale => selected.interface
export const gameLanguage = (): GameLanguage => selected.game
export const tr = (ru: string, en: string) => locale() === 'en' ? en : ru

export function selectLanguage(key: Preference, value: Locale): boolean {
  selected[key] = value
  try {
    localStorage.setItem('pro-at-home:' + key, value)
    return true
  } catch { return false }
}
