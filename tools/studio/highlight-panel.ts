import type { Snapshot } from '../../src/sets/index.ts'
import { previewAt, previewTrack } from '../../src/highlight/frames.ts'
import { highlightProfile } from '../../src/highlight/profile.ts'
import { styleFor, studioTracks, type StudioTrack, type TrackSettings } from '../../src/highlight/settings.ts'
import samples from '../../assets/highlight/slots.json' with { type: 'json' }
import { artwork, icon, type BarContent, type SlotVisual } from './scene-draw.ts'
import { tile, type Side } from './theme-textures.ts'
import type { Engine } from './engine.ts'
import { tr } from './i18n.ts'

export const skillNames = ['Vicious Stance', 'Guard Stance', 'Arcane Power', 'Accuracy', 'Haste', 'Prominence',
  'Hydro Blast', 'Erase', 'Divine Heal', 'Battle Roar', 'Focus', 'Magic Barrier']
export const shotNames = () => [
  tr('Оружие · физический заряд', 'Weapon · Soulshot'), tr('Оружие · магический заряд', 'Weapon · Spiritshot'),
  tr('Питомец · физический заряд', 'Pet · Soulshot'), tr('Питомец · магический заряд', 'Pet · Spiritshot'),
]

// F1–F4 have independent on/off states but share one native effect.
export const sampleTrack = (index: number): StudioTrack => index < 4 ? 'silver' : 'shot'
export const firstSlot = (track: StudioTrack) => track === 'silver' ? 0 : 5
export const sampleStates = () => [true, false, true, false, false, true, true, false]
export const trackFile = (track: StudioTrack) => track === 'shot' || track === 'flash' ? 'vitality' : 'cooldown'
export function sampleIcon(index: number) {
  return artwork('hl:' + index, index < 4 ? samples.skills[index]! : samples.shots[index - 4]!)
}
const fillers = ['s1086', 's1230', 's1235', 's1395', 's0045', 's0121', 's1077', 's1036'] as const
export function counter(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const nine = artwork('hl:9', samples.nine)
  ctx.drawImage(nine, x + 1, y + 13)
  ctx.drawImage(nine, x + 9, y + 13)
  ctx.drawImage(artwork('hl:+', samples.plus), x + 16, y + 13)
}

export function clipFrame(track: StudioTrack, time: number) {
  const { count, fps } = highlightProfile[track]
  return Math.floor(time * fps / 1000 + 1e-7) % count
}

type Clip = (index: number) => HTMLCanvasElement
export function clip(track: StudioTrack, data: Uint8Array): Clip {
  const { size, count } = highlightProfile[track], stride = size * size * 4
  if (data.length !== count * stride) throw Error('Invalid highlight clip: ' + track)
  const memo: HTMLCanvasElement[] = []
  return i => memo[i] ??= tile(data.subarray(i * stride, (i + 1) * stride), size, size)
}

export function singleFrame(track: StudioTrack, entry: TrackSettings, frame: number) {
  const { size } = highlightProfile[track]
  return tile(previewAt(track, entry, frame), size, size)
}

interface BankEntry {
  stock: Clip
  live: Clip
  base: Clip
  result: Clip
  key: string
  queued?: boolean
  next?: TrackSettings
}

// Cache only a single revision per track. During a slider gesture the
// requested frame is evaluated immediately; only the last clip is retained.
export function highlightBank(engine: Engine, repaint: () => void, fail: (err: unknown) => void) {
  let disposed = false
  const clips = new Map<StudioTrack, BankEntry>()
  function lookup(track: StudioTrack) {
    const cached = clips.get(track)
    if (cached) return cached
    const source = engine.highlights.get(track)
    const stock = clip(track, previewTrack(track, null))
    const base = !source || source.standard ? stock : clip(track, source.base)
    const live = !source || source.current === source.base ? base : clip(track, source.current)
    const bank: BankEntry = { stock, base, live, result: base, key: 'base' }
    clips.set(track, bank)
    return bank
  }
  async function fill(track: StudioTrack, bank: BankEntry) {
    if (bank.queued) return
    bank.queued = true
    try {
      while (bank.next && !disposed) {
        const requested = bank.next, key = bank.key
        delete bank.next
        const data = await engine.highlightFrames(track, requested)
        if (!disposed && key === bank.key) bank.result = clip(track, data)
      }
    } catch (e) {
      if (!disposed) fail(e)
    } finally {
      bank.queued = false
      if (!disposed) repaint()
    }
  }
  function update(item: Snapshot, compatible: (track: StudioTrack) => boolean) {
    for (const track of studioTracks) {
      const current = item.highlights[track]
      const use = item.highlightsEnabled && current.enabled && compatible(track)
      const bank = lookup(track)
      const key = use ? JSON.stringify([current.preset, styleFor(track, current)]) : 'base'
      if (bank.key === key) continue
      bank.key = key
      delete bank.next
      if (!use) bank.result = bank.base
      else if (current.preset === 'standard') bank.result = bank.stock
      else {
        const recent: HTMLCanvasElement[] = []
        bank.result = i => recent[i] ??= singleFrame(track, current, i)
        bank.next = current
        void fill(track, bank)
      }
    }
  }
  return {
    update,
    get: (track: StudioTrack, side: Side, index: number) => lookup(track)[side](index),
    ready: () => ![...clips.values()].some(e => e.queued),
    dispose() { disposed = true; clips.clear() },
  }
}
export type HighlightBank = ReturnType<typeof highlightBank>

export function panelContent(bank: HighlightBank, side: Side, time: number, active: readonly boolean[],
    flashSlot = -1, flashFrame = -1, cooldown?: HTMLCanvasElement, cooling = 5): BarContent {
  function cell(i: number): SlotVisual {
    const track = sampleTrack(i)
    return {
      icon: sampleIcon(i),
      overlay: active[i] ? bank.get(track, side, clipFrame(track, time)) : undefined,
      burst: flashSlot === i && flashFrame >= 0 ? bank.get('flash', side, flashFrame) : undefined,
    }
  }
  const skills = [0, 1, 2, 3].map(cell)
  const cooldownAt = (row: number, index: number) => row * 12 + index === cooling ? cooldown : undefined
  fillers.forEach((key, i) => skills.push({ icon: icon(key), overlay: cooldownAt(0, i + 4) }))
  return { skills, shots: [4, 5, 6, 7].map(cell), counter, cooldownAt }
}
