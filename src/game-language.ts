export type GameLanguage = 'ru' | 'en'

// The game uses "e", not the UI locale "en", for its English DAT resources.
export const gameFiles = {
  ru: { systemMessages: 'systemmsg-ru.dat' },
  en: { systemMessages: 'systemmsg-e.dat' },
} as const satisfies Record<GameLanguage, { systemMessages: string }>
