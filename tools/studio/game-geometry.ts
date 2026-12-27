// Scryde High Five. Native controls from the read-only layout.bin dump,
// checked against art/interface-reference.png and art/hud.png. Coordinates
// are in client pixels. The stage can scale them only after compositing.
export const status = {
  width: 179, height: 80, meterX: 19, meterY: [23, 36, 49], meterWidth: 155,
  expX: 28, expY: 62, expWidth: 146, vitalityY: 74,
} as const

// RadarMapWnd: a 256px square anchored at top right with offset (38,-38).
// The original 211 × 195 crop includes 9px of title bar and 6px of desktop.
// Convert all anchors to the visible 205 × 186 region, without scaling.
const left = -13, top = -38, right = left + 256
export const radarView = {
  width: 205, height: 186, left: left + 38, top: top + 38, side: 179,
  centerX: left + 128, centerY: top + 128,
  groupX: left + 62, groupY: top + 94, checkX: left + 83, checkY: top + 102,
} as const

export const radarButtons = [
  { id: 'plus', x: left + 49, y: top + 57, width: 20, height: 20, rimX: left + 46, rimY: top + 55, size: 27 },
  { id: 'minus', x: left + 66, y: top + 42, width: 20, height: 20, rimX: left + 63, rimY: top + 40, size: 27 },
  { id: 'options', x: right - 43 - 27, y: top + 48, width: 27, height: 27, rimX: right - 40 - 34, rimY: top + 45, size: 34 },
  { id: 'recommend', x: right - 42 - 20, y: top + 163, width: 20, height: 20, rimX: right - 38 - 27, rimY: top + 161, size: 27 },
  { id: 'stream', x: right - 57 - 20, y: top + 182, width: 20, height: 20, rimX: right - 53 - 27, rimY: top + 180, size: 27 },
] as const

const shotSize = 29
const selector = { width: 105, height: 91, arrowX: 75, arrowY: 14 }

// Each ShortcutWndHorizontal[_n] or ShortcutWndVertical[_n] is an
// independent row. Numbering starts at the bottom or at the right.
// Do not divide the backdrop by twelve: the 34px items have 3px gaps.
export function shortcutLayout(vertical: boolean, count: number) {
  const rows = Math.min(5, Math.max(1, Math.round(count)))
  const point = (along: number, across: number): [number, number] =>
    vertical ? [across, along] : [along, across]
  const at = (row: number) => 38 * (rows - 1 - row)
  const [width, height] = point(494, rows * 38)
  return {
    width, height, rows, at,
    // Keep the familiar central position if possible. In Fit on a small
    // viewport reserve the picker plus a six-pixel margin outside the row.
    anchor(canvasWidth: number, canvasHeight: number) {
      const ox = Math.floor((canvasWidth - 900) / 2), oy = Math.floor((canvasHeight - 550) / 2)
      const left = vertical ? selector.width + shotSize + 6 : 0
      const top = vertical ? 0 : selector.height + shotSize + 7
      return [Math.max(Math.round((900 - width) / 2), left - ox),
        Math.max(Math.round((550 - height) / 2), top - oy)] as const
    },
    slot: (row: number, column: number) => point(35 + column * 37, at(row) + 2),
    group: (row: number): [number, number, number, number] => [...point(183, at(row)), ...point(145, 38)],
  }
}

// AutoShotItemWnd_HorWnd / _VerWnd @117881 / 128437. The pet group is
// not a rotation of the weapon group: its offsets are 88px and 90px.
export function autoShotLayout(vertical: boolean, pet: boolean, selected: number) {
  const groups = (pet ? [0, 1] : [0]).map(i => {
    const along = 16 + i * (vertical ? 90 : 88)
    // HorWnd has a one-pixel gap between the last shot texel and its parent.
    const top = -shotSize - 1
    const bounds = vertical ? { x: -shotSize, y: along, w: shotSize, h: 76 } : { x: along, y: top, w: 79, h: shotSize }
    const header = vertical ? [-23, along] as const : [along, top + 6] as const
    const slots = [0, 1].map(n => vertical
      ? [-shotSize, along + 18 + n * 29] as const : [along + 20 + n * 30, top] as const)
    return { bounds, header, slots, pet: i === 1 }
  })
  // AutoShotItemSubWnd @139361 is 105×91. The 10×8 or 8×10 pointer
  // protrudes by one pixel. Its center points at the selected slot.
  const slot = groups.flatMap(group => group.slots)[selected - 1]
  const picker = slot && {
    x: slot[0] - (vertical ? selector.width : selector.arrowX - 14),
    y: slot[1] - (vertical ? selector.arrowY - 14 : selector.height),
    w: selector.width + Number(vertical), h: selector.height + Number(!vertical),
  }
  return { groups, picker }
}
