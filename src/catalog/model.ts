import type { Cells } from 'datelier/sdk'
import type { TextureInfo, Pixels } from 'utx-engine'
import type { Resolution } from './links.ts'

export interface ResourceFile {
  readonly path: string
  readonly name: string
  readonly family: 'dat' | 'utx'
  readonly size: number
  readonly sha256?: string
  readonly state: 'ok' | 'partial' | 'unsupported' | 'error'
  readonly code?: string
  readonly issue?: string
  readonly container?: string
  readonly profile?: string
  readonly keys?: readonly string[]
  readonly count: number
}

export interface Texture {
  readonly file: ResourceFile
  readonly path: string
  readonly info: TextureInfo
  readonly issue?: string
  readonly dependency?: string
}
export interface RecordAddress {
  readonly file: ResourceFile
  readonly index: number
  readonly key: Cells
  readonly label: string
}
export interface Link {
  readonly row: RecordAddress
  readonly field: string
  readonly value: string
  readonly match: Resolution<Texture>
}

export interface Catalog {
  readonly files: readonly ResourceFile[]
  readonly rows: readonly RecordAddress[]
  readonly textures: readonly Texture[]
  readonly links: readonly Link[]
  resolve(value: string): Resolution<Texture>
  /** Only unambiguous uses. Inspect match.status to distinguish exact paths from short names. */
  uses(texture: Texture): readonly Link[]
  possibleUses(texture: Texture): readonly Link[]
  references(row: RecordAddress): readonly Link[]
  names(row: RecordAddress): readonly RecordAddress[]
  peers(row: RecordAddress): readonly RecordAddress[]
  cells(row: RecordAddress): Promise<Cells>
  findRows(file: string, key: Cells): readonly RecordAddress[]
  pixels(texture: Texture, level?: number): Promise<Pixels>
}
