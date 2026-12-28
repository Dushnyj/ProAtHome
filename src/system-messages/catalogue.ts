import { references, type Localized, type ScreenTemplate } from './reference.ts'
import { shortText, suggestions } from './templates.ts'

export type Topic = keyof typeof references
export const topics = Object.freeze(Object.keys(references) as Topic[])

// The categories above describe the catalogue. A style, in contrast, is
// an explicit, disjoint allowlist for a group of color and chat rules.
const styles = {
  target: { role: 'warning', ids: [22, 50, 51, 84, 85, 109, 181, 563, 564, 748] },
  conditions: { role: 'warning', ids: [33, 104, 113, 137, 1123] },
  resources: { role: 'danger', ids: [23, 24, 140, 610] },
  interruption: { role: 'danger', ids: [27, 3256] },
  cooldown: { role: 'muted', ids: [48, 1913, 1914, 2303, 2304, 2305, 3263, 3264, 3265] },
  incoming: { role: 'damage', ids: [36, 37, 686] },
  defense: { role: 'success', ids: [35, 42, 111, 1281, 1998, 2000] },
  miss: { role: 'warning', ids: [43, 158, 1999] },
  critical: { role: 'accent', ids: [44, 1280, 361, 1667, 1668] },
  barrier: { role: 'defense', ids: [6528, 6529, 6530] },
  healing: { role: 'healing', ids: [1066, 1067, 1068, 1069, 1405, 1406] },
  effect: { role: 'defense', ids: [110, 6508] },
  removed: { role: 'warning', ids: [92, 749] },
  use: { role: 'muted', ids: [46, 47, 936, 6514] },
  supplies: { role: 'warning', ids: [112, 337, 338, 339, 530, 531, 532, 2226] },
  loot: { role: 'loot', ids: [28, 29, 30, 52, 53, 54, 369, 371] },
  experience: { role: 'muted', ids: [45, 95, 331, 362, 3259, 6011] },
  progress: { role: 'success', ids: [96] },
  inventory: { role: 'warning', ids: [129, 422] },
  companion: { role: 'warning', ids: [1520, 1700, 1701, 2394, 2395, 2396] },
  death: { role: 'danger', ids: [2344] },
  kill: { role: 'success', ids: [2345] },
  clan: { role: 'muted', ids: [6509, 6510] },
  olympiad: { role: 'warning', ids: [1492, 1507, 1508, 1509] },
  pointsWon: { role: 'success', ids: [1657] },
  pointsLost: { role: 'damage', ids: [1658] },
  assist: { role: 'accent', ids: [2429] },
  battleState: { role: 'accent', ids: [242, 323, 2016] },
  siege: { role: 'warning', ids: [283, 284, 287, 2050] },
  items: { role: 'danger', ids: [1435, 2156] },
  matches: { role: 'accent', ids: [1493, 1503, 1504, 1505, 2408] },
} as const
export type Style = keyof typeof styles
export type Role = (typeof styles)[Style]['role']
export const styleNames = Object.freeze(Object.keys(styles) as Style[])
export const roleFor = (style: Style) => styles[style].role

export interface MessageEvent {
  readonly id: number
  readonly topic: Topic
  readonly style: Style | undefined
  readonly type: string
  readonly group: number
  readonly color: string
  readonly original: Localized
  readonly native: ScreenTemplate | undefined
  readonly short: Localized | undefined
  readonly suggestion: ScreenTemplate | undefined
  readonly editable: boolean
}

const nativeResults = new Set([139, 612, 1595, 1597, 6519])
const byStyle = new Map<number, Style>()
for (const style of styleNames) {
  for (const id of styles[style].ids) {
    if (byStyle.has(id)) throw new Error('Duplicate system message style: ' + id)
    byStyle.set(id, style)
  }
}

const index = new Map<number, MessageEvent>()
for (const topic of topics) {
  for (const [id, type, group, color, ru, en, native] of references[topic]) {
    const style = byStyle.get(id)
    const short = shortText.get(id)
    const suggestion = suggestions.get(id)
    if (index.has(id) || (short && !style) || (native && (style || suggestion)))
      throw new Error('Inconsistent system message reference: ' + id)
    index.set(id, Object.freeze({
      id, topic, type, group, color, style, original: Object.freeze({ ru, en }),
      native: native && Object.freeze(native), short: short && Object.freeze(short),
      suggestion: suggestion && Object.freeze(suggestion),
      editable: !!style || !!suggestion || nativeResults.has(id),
    }))
  }
}

export const catalogue = Object.freeze([...index.values()].sort((a,b) => a.id - b.id))
export const messageById = (id: number) => index.get(id)
