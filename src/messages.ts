// Keep native error types and Russian messages for existing SDK consumers.
// Choose a language only at the UI boundary, before posting text across a worker.
const english = Symbol('english')

export function failure(ru: string, en: string, kind: ErrorConstructor = Error): Error {
  return Object.assign(new kind(ru), { [english]: en })
}

export function errorText(error: unknown, lang: 'ru' | 'en'): string {
  if (!(error instanceof Error)) return String(error)
  if (lang === 'en' && english in error && typeof error[english] === 'string') return error[english]
  return error.message
}
