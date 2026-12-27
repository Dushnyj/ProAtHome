export type Scope = 'links' | 'rows' | 'textures' | 'files'
export type Status = 'exact' | 'unique' | 'ambiguous' | 'missing' | 'unavailable' | 'invalid' | 'ok' | 'partial' | 'unsupported' | 'error' | 'linked' | 'plain'
export type Input = { path: string; file: File }
export type Summary = {
  files: number; dat: number; utx: number; rows: number; textures: number; links: number
  resolved: number; problems: number; failed: number
}
export type Entry = {
  id: string; title: string; subtitle: string; status: Status
  hint: string; // Short metadata e.g. format and dimensions
  preview?: string // texture id
}
export type Query = {
  scope: Scope; term: string; status: Status | 'issues' | ''; related?: string // id of file, record or texture
}
export type Request =
  | { kind: 'open'; inputs: Input[] }
  | { kind: 'query'; seq: number; query: Query; offset: number; limit: number }
  | { kind: 'detail'; seq: number; id: string }
  | { kind: 'cells'; seq: number; id: string }
  | { kind: 'preview'; seq: number; id: string }
export type Detail = Entry & {
  fields: [string, string][]
  targets: Entry[] // resolved, or candidates; includes texture id and preview
  uses: number // for texture: number of resolved references; for file: number of links or textures
  possible?: number // ambiguous or unavailable references, never counted in uses
  peers?: Entry[]
  record?: string
  records?: number
  scope: Scope; file: string // file id
  family: 'dat' | 'utx'
}
export type Reply =
  | { kind: 'progress'; done: number; total: number; path: string }
  | { kind: 'ready'; summary: Summary }
  | { kind: 'page'; seq: number; total: number; offset: number; items: Entry[] }
  | { kind: 'detail'; seq: number; item: Detail }
  | { kind: 'cells'; seq: number; fields: [string, string][] }
  | { kind: 'preview'; seq: number; bitmap: ImageBitmap }
  | { kind: 'error'; message: string; seq?: number }
