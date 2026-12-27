import type { Pixels } from 'utx-engine'

export interface Selection {
  path: string
  color: readonly [number, number, number]
  width: number
}
export type Request =
  | { type: 'open'; file: File }
  | { type: 'preview' | 'export'; selection: Selection }

export type Reply =
  | { type: 'index'; paths: string[]; filename: string }
  | { type: 'preview'; path: string; before: Pixels; after: Pixels; format: string; levels: number }
  | { type: 'export'; filename: string; bytes: Uint8Array<ArrayBuffer>; changed: number }
  | { type: 'error'; message: string }

export interface Envelope<T> { id: number; data: T }
